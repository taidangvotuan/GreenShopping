import { ConflictException } from '@nestjs/common';
import { OrdersService } from '../../src/modules/cart-order/orders/orders.service';
import type { PaymentsService } from '../../src/modules/payment-refund/payments/payments.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

function setup() {
  const order = {
    id: 'order-1',
    status: 'AWAITING_PAYMENT',
    payment: { status: 'PENDING', method: 'MOCK', expiresAt: new Date(0) },
  };
  const masterOrder = {
    findFirst: jest.fn().mockResolvedValue(order),
    findMany: jest.fn().mockResolvedValue([{ ...order, _count: { subOrders: 1 }, subOrders: [] }]),
    count: jest.fn().mockResolvedValue(1),
  };
  const db = { masterOrder, $transaction: (reads: Promise<unknown>[]) => Promise.all(reads) };
  const payments = { expirePending: jest.fn() };
  const service = new OrdersService(
    db as unknown as PrismaService,
    payments as unknown as PaymentsService,
  );
  return { service, masterOrder, payments, order };
}

describe('Giám sát đơn hàng (UC-21)', () => {
  it('xem danh sách và chi tiết không kích hoạt xử lý giao dịch hết hạn', async () => {
    const { service, payments, order } = setup();
    const result = await service.manage({});
    expect(result.items).toMatchObject([order]);
    await expect(service.managedDetail(order.id)).resolves.toMatchObject(order);
    expect(payments.expirePending).not.toHaveBeenCalled();
  });

  it('báo dữ liệu chưa sẵn sàng nếu đơn còn thiếu giao dịch thanh toán', async () => {
    const { service, masterOrder, order } = setup();
    masterOrder.findFirst.mockResolvedValueOnce({ ...order, payment: null });
    await expect(service.managedDetail(order.id)).rejects.toThrow(ConflictException);
  });

  it('luồng khách vẫn cập nhật giao dịch hết hạn và truy vấn đúng chủ đơn', async () => {
    const { service, masterOrder, payments, order } = setup();
    await service.detail('buyer-1', order.id);
    expect(payments.expirePending).toHaveBeenCalledWith('buyer-1', order.id);
    expect(masterOrder.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: order.id, userId: 'buyer-1' } }),
    );
  });
});
