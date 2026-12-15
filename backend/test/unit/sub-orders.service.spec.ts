import { ConflictException, NotFoundException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvent } from '../../src/common/events/domain-events';
import {
  cancelSubOrderInTransaction,
  SubOrdersService,
} from '../../src/modules/cart-order/sub-orders/sub-orders.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const USER_ID = '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11';
const ORDER_ID = '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f';
const SUB_ORDER_ID = '4e5f6a7b-8c9d-4e0f-9a1b-2c3d4e5f6a7b';

const decimal = (value: number) => ({
  gt: (other: number) => value > other,
  toString: () => String(value),
  valueOf: () => value,
});

function setup(options: {
  status?: string;
  total?: number;
  payment?: { id: string; method: string; status: string } | null;
  remaining?: number;
  siblings?: string[];
  delivered?: boolean;
}) {
  const tx = {
    $queryRaw: jest.fn(),
    subOrder: {
      findUniqueOrThrow: jest
        .fn()
        // 1) trạng thái hiện tại (SubOrdersService) 2) chi tiết để hủy (cancelSubOrderInTransaction)
        .mockResolvedValueOnce({ status: options.status ?? 'PROCESSING' })
        .mockResolvedValueOnce({
          id: SUB_ORDER_ID,
          masterOrderId: ORDER_ID,
          grandTotal: decimal(options.total ?? 120_000),
          items: [
            { productId: 'product-b', quantity: 1 },
            { productId: 'product-a', quantity: 3 },
          ],
          masterOrder: { userId: USER_ID, payment: options.payment ?? null },
          history: options.delivered ? [{ id: 9 }] : [],
        }),
      update: jest.fn(),
      count: jest.fn().mockResolvedValue(options.remaining ?? 1),
      findMany: jest
        .fn()
        .mockResolvedValue((options.siblings ?? ['CANCELLED', 'DELIVERED']).map((status) => ({ status, shipment: null }))),
    },
    product: { update: jest.fn() },
    promotionRedemption: { updateMany: jest.fn() },
    payment: { update: jest.fn() },
    refund: {
      create: jest.fn().mockResolvedValue({ id: 'refund-1', amount: decimal(120_000), status: 'PENDING' }),
    },
    masterOrder: { update: jest.fn().mockResolvedValue({ payment: options.payment ?? null }) },
  };
  const db = {
    subOrder: { findFirst: jest.fn().mockResolvedValue({ id: SUB_ORDER_ID }) },
    $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)),
  };
  const events = { emitAsync: jest.fn().mockResolvedValue([]) };
  const service = new SubOrdersService(db as unknown as PrismaService, events as unknown as EventEmitter2);
  return { service, db, tx, events };
}

describe('SubOrdersService.cancelByCustomer — UC-07', () => {
  it('đơn con không thuộc khách → 404', async () => {
    const { service, db } = setup({});
    db.subOrder.findFirst.mockResolvedValue(null);
    await expect(service.cancelByCustomer(USER_ID, ORDER_ID, SUB_ORDER_ID, 'Đặt nhầm')).rejects.toThrow(
      NotFoundException,
    );
  });

  it.each(['READY', 'IN_TRANSIT', 'DELIVERED'])('đơn con đã %s → 409, không hoàn kho', async (status) => {
    const { service, tx } = setup({ status });
    await expect(service.cancelByCustomer(USER_ID, ORDER_ID, SUB_ORDER_ID, 'Đặt nhầm')).rejects.toThrow(
      ConflictException,
    );
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it('đã trả online → hoàn kho theo thứ tự productId, tạo Refund PENDING, phát sub-order.cancelled', async () => {
    const payment = { id: 'payment-1', method: 'MOCK', status: 'SUCCEEDED' };
    const { service, tx, events } = setup({ payment });

    const result = await service.cancelByCustomer(USER_ID, ORDER_ID, SUB_ORDER_ID, 'Đặt nhầm');

    expect(tx.$queryRaw.mock.calls.map(([sql]) => sql.join('?'))).toEqual([
      expect.stringMatching(/FROM `user` .* FOR SHARE/),
      expect.stringMatching(/FROM master_order .* FOR UPDATE/),
    ]);
    expect(tx.product.update.mock.calls.map(([args]) => args.where.id)).toEqual(['product-a', 'product-b']);
    expect(tx.subOrder.update).toHaveBeenCalledWith({
      where: { id: SUB_ORDER_ID },
      data: {
        status: 'CANCELLED',
        history: {
          create: { status: 'CANCELLED', source: 'CUSTOMER', actorUserId: USER_ID, note: 'Đặt nhầm' },
        },
      },
    });
    expect(tx.refund.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentId: 'payment-1', subOrderId: SUB_ORDER_ID, reason: 'Đặt nhầm' }),
      }),
    );
    expect(events.emitAsync).toHaveBeenCalledWith(
      DomainEvent.SubOrderCancelled,
      expect.objectContaining({ tx, subOrderId: SUB_ORDER_ID, userId: USER_ID, wasDelivered: false }),
    );
    // 1 đơn con hủy + 1 đơn con đã giao → đơn tổng COMPLETED (không kẹt SHIPPING)
    expect(tx.masterOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'COMPLETED' } }),
    );
    expect(result).toMatchObject({ status: 'CANCELLED', orderStatus: 'COMPLETED', refund: { id: 'refund-1' } });
  });

  it('COD → không tạo Refund mà giảm số tiền phải thu', async () => {
    const payment = { id: 'payment-1', method: 'COD', status: 'PENDING' };
    const { service, tx } = setup({ payment, remaining: 1, siblings: ['CANCELLED', 'PROCESSING'] });

    await service.cancelByCustomer(USER_ID, ORDER_ID, SUB_ORDER_ID, 'Đổi ý');

    expect(tx.refund.create).not.toHaveBeenCalled();
    expect(tx.payment.update).toHaveBeenCalledWith({
      where: { id: 'payment-1' },
      data: { amount: { decrement: expect.anything() } },
    });
  });

  it('COD hủy đơn con cuối cùng → giao dịch CANCELLED, đơn tổng CANCELLED', async () => {
    const payment = { id: 'payment-1', method: 'COD', status: 'PENDING' };
    const { service, tx } = setup({ payment, remaining: 0, siblings: ['CANCELLED'] });

    const result = await service.cancelByCustomer(USER_ID, ORDER_ID, SUB_ORDER_ID, 'Đổi ý');

    expect(tx.payment.update).toHaveBeenCalledWith({
      where: { id: 'payment-1' },
      data: expect.objectContaining({ status: 'CANCELLED', events: { create: { status: 'CANCELLED' } } }),
    });
    expect(result.orderStatus).toBe('CANCELLED');
  });

  it('COD vẫn đóng giao dịch khi đơn con cuối cùng có tổng tiền bằng 0', async () => {
    const payment = { id: 'payment-1', method: 'COD', status: 'PENDING' };
    const { service, tx } = setup({ total: 0, payment, remaining: 0, siblings: ['CANCELLED'] });

    await service.cancelByCustomer(USER_ID, ORDER_ID, SUB_ORDER_ID, 'Đổi ý');

    expect(tx.payment.update).toHaveBeenCalledWith({
      where: { id: 'payment-1' },
      data: expect.objectContaining({ status: 'CANCELLED', events: { create: { status: 'CANCELLED' } } }),
    });
    expect(tx.refund.create).not.toHaveBeenCalled();
  });
});

describe('cancelSubOrderInTransaction — dùng chung cho hủy sau khi giao thất bại', () => {
  it('đơn con từng giao thành công → báo wasDelivered để thu hồi điểm đã cộng', async () => {
    const { tx, events } = setup({ delivered: true });
    tx.subOrder.findUniqueOrThrow.mockReset().mockResolvedValueOnce({
      id: SUB_ORDER_ID,
      masterOrderId: ORDER_ID,
      grandTotal: decimal(0),
      items: [],
      masterOrder: { userId: USER_ID, payment: null },
      history: [{ id: 9 }],
    });

    await cancelSubOrderInTransaction(tx as never, events as unknown as EventEmitter2, {
      subOrderId: SUB_ORDER_ID,
      actorUserId: 'staff-1',
      source: 'MANUAL',
      reason: 'Giao thất bại 2 lần',
    });

    expect(events.emitAsync).toHaveBeenCalledWith(
      DomainEvent.SubOrderCancelled,
      expect.objectContaining({ wasDelivered: true, reason: 'Giao thất bại 2 lần' }),
    );
  });
});
