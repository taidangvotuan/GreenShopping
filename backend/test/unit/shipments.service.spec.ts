import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { AuthenticatedUser } from '../../src/common/interfaces/authenticated-request.interface';
import { Prisma } from '../../src/generated/prisma/client';
import type { AhamoveDispatchService } from '../../src/modules/shipment-carbon/shipments/ahamove-dispatch.service';
import {
  AHAMOVE_FALLBACK_AFTER_MS,
  ShipmentsService,
} from '../../src/modules/shipment-carbon/shipments/shipments.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const SUB_ORDER_ID = '4e5f6a7b-8c9d-4e0f-9a1b-2c3d4e5f6a7b';
const MASTER_ORDER_ID = '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f';

const staff: AuthenticatedUser = {
  userId: '0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  email: 'staff@test.greenshopping.vn',
  roles: ['STAFF'],
  permissions: [],
  jti: '3f9c5a8e-1d2b-4c6f-8a7e-9b0c1d2e3f40',
  tokenExpiresAt: new Date('2030-01-01T00:00:00.000Z'),
};
const seller: AuthenticatedUser = { ...staff, email: 'seller@test.greenshopping.vn', roles: ['SELLER'] };
const admin: AuthenticatedUser = { ...staff, email: 'admin@test.greenshopping.vn', roles: ['ADMIN'] };

function setup(options: {
  status: string;
  payment: { method: string; status: string };
  siblings: string[];
  masterPayment?: { id: string; method: string; status: string };
}) {
  const db = {
    $queryRaw: jest.fn(),
    subOrder: {
      findFirst: jest
        .fn()
        .mockResolvedValueOnce({ masterOrderId: MASTER_ORDER_ID })
        .mockResolvedValueOnce({
          id: SUB_ORDER_ID,
          masterOrderId: MASTER_ORDER_ID,
          status: options.status,
          masterOrder: { payment: options.payment },
        }),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue(options.siblings.map((status) => ({ status }))),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: SUB_ORDER_ID }),
    },
    masterOrder: {
      update: jest.fn().mockResolvedValue({
        // Payment thật luôn có amount (COD: số còn phải thu); COD-01 đọc nó khi đơn hoàn tất.
        payment: options.masterPayment ?? { id: 'payment-1', amount: new Prisma.Decimal(150_000), ...options.payment },
      }),
    },
    payment: { update: jest.fn() },
  };
  Object.assign(db, { $transaction: jest.fn((fn: (client: typeof db) => unknown) => fn(db)) });
  const events = { emitAsync: jest.fn().mockResolvedValue([]) };
  const service = new ShipmentsService(
    db as unknown as PrismaService,
    { enabled: false } as AhamoveDispatchService,
    events as unknown as EventEmitter2,
  );
  return { service, db, events };
}

describe('ShipmentsService.update — đồng bộ thanh toán ↔ giao hàng', () => {
  it('NV-01: COD giao xong đơn con cuối → đơn COMPLETED, thanh toán chuyển PENDING_MANUAL_RECONCILIATION (không SUCCEEDED)', async () => {
    const { service, db } = setup({
      status: 'OUT_FOR_DELIVERY',
      payment: { method: 'COD', status: 'PENDING' },
      siblings: ['DELIVERED', 'DELIVERED'],
    });

    await service.update(staff, SUB_ORDER_ID, {
      expectedStatus: 'OUT_FOR_DELIVERY',
      status: 'DELIVERED',
    });

    expect(db.masterOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'COMPLETED' } }),
    );
    expect(db.payment.update).toHaveBeenCalledWith({
      where: { id: 'payment-1' },
      data: {
        status: 'PENDING_MANUAL_RECONCILIATION',
        events: { create: { status: 'PENDING_MANUAL_RECONCILIATION' } },
      },
    });
    const { data } = db.payment.update.mock.calls[0][0];
    expect(data).not.toHaveProperty('resolvedAt');
  });

  it('COD còn đơn con chưa giao → chưa đụng tới trạng thái thanh toán', async () => {
    const { service, db } = setup({
      status: 'OUT_FOR_DELIVERY',
      payment: { method: 'COD', status: 'PENDING' },
      siblings: ['DELIVERED', 'IN_TRANSIT'],
    });

    await service.update(staff, SUB_ORDER_ID, {
      expectedStatus: 'OUT_FOR_DELIVERY',
      status: 'DELIVERED',
    });

    expect(db.payment.update).not.toHaveBeenCalled();
  });

  it('đơn online (MOCK) chưa thanh toán thành công → 409, không cập nhật vận chuyển', async () => {
    const { service, db } = setup({
      status: 'PROCESSING',
      payment: { method: 'MOCK', status: 'PENDING' },
      siblings: ['PROCESSING'],
    });

    await expect(
      service.update(staff, SUB_ORDER_ID, {
        expectedStatus: 'PROCESSING', status: 'READY', override: true, note: 'Hỗ trợ người bán.',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.subOrder.update).not.toHaveBeenCalled();
  });

  it('đơn con đang chờ thanh toán → 404 (không nằm trong phạm vi giao hàng)', async () => {
    const { service, db } = setup({
      status: 'AWAITING_PAYMENT',
      payment: { method: 'MOCK', status: 'PENDING' },
      siblings: ['AWAITING_PAYMENT'],
    });

    await expect(
      service.update(staff, SUB_ORDER_ID, {
        expectedStatus: 'PROCESSING', status: 'READY', override: true, note: 'Hỗ trợ người bán.',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(db.subOrder.update).not.toHaveBeenCalled();
  });
});

describe('ShipmentsService.update — server tự xác định nguồn mốc giao hàng', () => {
  const paidCod = { method: 'COD', status: 'PENDING' };
  const lastHistory = (db: ReturnType<typeof setup>['db']) =>
    db.subOrder.update.mock.calls[0][0].data.history.create;

  it('người bán xác nhận READY → nguồn SELLER, nhật ký ghi đúng người thao tác', async () => {
    const { service, db } = setup({ status: 'PROCESSING', payment: paidCod, siblings: ['READY'] });
    await service.update(seller, SUB_ORDER_ID, { expectedStatus: 'PROCESSING', status: 'READY' });
    expect(lastHistory(db)).toMatchObject({ status: 'READY', source: 'SELLER', actorUserId: seller.userId });
  });

  it('Staff đổi READY mà không bật override → 403, không đụng DB', async () => {
    const { service, db } = setup({ status: 'PROCESSING', payment: paidCod, siblings: ['PROCESSING'] });
    await expect(
      service.update(staff, SUB_ORDER_ID, { expectedStatus: 'PROCESSING', status: 'READY' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.subOrder.findFirst).not.toHaveBeenCalled();
  });

  it('người bán không được bật override hay mô phỏng vận chuyển → 403', async () => {
    const { service } = setup({ status: 'READY', payment: paidCod, siblings: ['READY'] });
    await expect(
      service.update(seller, SUB_ORDER_ID, { expectedStatus: 'READY', status: 'IN_TRANSIT' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.update(seller, SUB_ORDER_ID, {
        expectedStatus: 'READY', status: 'IN_TRANSIT', override: true, note: 'Thử',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('Staff không bật override → nguồn SIMULATION', async () => {
    const { service, db } = setup({ status: 'READY', payment: paidCod, siblings: ['IN_TRANSIT'] });
    await service.update(staff, SUB_ORDER_ID, { expectedStatus: 'READY', status: 'IN_TRANSIT' });
    expect(lastHistory(db)).toMatchObject({ source: 'SIMULATION', actorUserId: staff.userId });
  });

  it.each([staff, admin])('override của %p → MANUAL, bắt buộc có lý do', async (operator) => {
    const missing = setup({ status: 'READY', payment: paidCod, siblings: ['IN_TRANSIT'] });
    await expect(
      missing.service.update(operator, SUB_ORDER_ID, {
        expectedStatus: 'READY', status: 'IN_TRANSIT', override: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(missing.db.subOrder.update).not.toHaveBeenCalled();

    const { service, db } = setup({ status: 'READY', payment: paidCod, siblings: ['IN_TRANSIT'] });
    await service.update(operator, SUB_ORDER_ID, {
      expectedStatus: 'READY', status: 'IN_TRANSIT', override: true, note: 'Đã gọi tài xế xác nhận.',
    });
    expect(lastHistory(db)).toMatchObject({
      source: 'MANUAL', actorUserId: operator.userId, note: 'Đã gọi tài xế xác nhận.',
    });
  });
});

describe('ShipmentsService.fallbackToSimulation — lối thoát cho vận đơn Ahamove bị kẹt', () => {
  function setupFallback(order: {
    status: string;
    shipment: {
      provider: string;
      dispatchStatus: string;
      trackingCode: string | null;
      createdAt: Date;
      providerStatusAt?: Date | null;
    } | null;
    lastEventAgeMs?: number;
  }) {
    const db = {
      $queryRaw: jest.fn(),
      subOrder: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({ masterOrderId: MASTER_ORDER_ID })
          .mockResolvedValueOnce({
            status: order.status,
            shipment: order.shipment && { id: 'shipment-1', ...order.shipment },
            history:
              order.lastEventAgeMs === undefined
                ? []
                : [{ createdAt: new Date(Date.now() - order.lastEventAgeMs) }],
          }),
        update: jest.fn(),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: SUB_ORDER_ID }),
      },
    };
    Object.assign(db, { $transaction: jest.fn((fn: (client: typeof db) => unknown) => fn(db)) });
    const service = new ShipmentsService(
      db as unknown as PrismaService,
      { enabled: true } as AhamoveDispatchService,
      { emitAsync: jest.fn() } as unknown as EventEmitter2,
    );
    return { service, db };
  }
  const ahamove = (dispatchStatus: string, ageMs: number, trackingCode: string | null = null) => ({
    provider: 'AHAMOVE_STAGING',
    dispatchStatus,
    trackingCode,
    createdAt: new Date(Date.now() - ageMs),
  });

  it('vận đơn FAILED → chuyển ngay sang SIMULATION, ghi MANUAL kèm lý do', async () => {
    const { service, db } = setupFallback({ status: 'READY', shipment: ahamove('FAILED', 0) });
    await service.fallbackToSimulation(staff, SUB_ORDER_ID, '  Ahamove từ chối tạo vận đơn  ');
    const { data } = db.subOrder.update.mock.calls[0][0];
    expect(data.shipment.update).toEqual({
      provider: 'SIMULATION',
      trackingCode: `SIM-${SUB_ORDER_ID.toUpperCase()}`,
      dispatchStatus: 'CREATED',
      providerStatusAt: null,
    });
    expect(data.history.create).toEqual({
      status: 'READY',
      source: 'MANUAL',
      actorUserId: staff.userId,
      note: 'Chuyển sang giao mô phỏng. Lý do: Ahamove từ chối tạo vận đơn',
    });
  });

  it('vận đơn đã tạo nhưng READY quá 1 giờ → được chuyển, giữ lại mã Ahamove cũ trong nhật ký', async () => {
    const { service, db } = setupFallback({
      status: 'READY',
      shipment: ahamove('CREATED', AHAMOVE_FALLBACK_AFTER_MS + 1_000, 'AHA123'),
    });
    await service.fallbackToSimulation(admin, SUB_ORDER_ID, 'Không có tài xế nhận đơn');
    expect(db.subOrder.update.mock.calls[0][0].data.history.create.note).toBe(
      'Chuyển sang giao mô phỏng (vận đơn Ahamove cũ: AHA123). Lý do: Không có tài xế nhận đơn',
    );
  });

  it('vận đơn chưa lỗi và chưa quá 1 giờ → 409', async () => {
    const { service, db } = setupFallback({ status: 'READY', shipment: ahamove('CREATED', 60_000) });
    await expect(service.fallbackToSimulation(admin, SUB_ORDER_ID, 'Thử')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(db.subOrder.update).not.toHaveBeenCalled();
  });

  it.each(['IN_TRANSIT', 'OUT_FOR_DELIVERY'])(
    'vận đơn %s không có cập nhật quá 1 giờ → chuyển, giữ nguyên trạng thái hiện tại',
    async (status) => {
      const { service, db } = setupFallback({
        status,
        shipment: ahamove('CREATED', 3 * AHAMOVE_FALLBACK_AFTER_MS, 'AHA456'),
        lastEventAgeMs: AHAMOVE_FALLBACK_AFTER_MS + 1_000,
      });
      await service.fallbackToSimulation(staff, SUB_ORDER_ID, 'Tài xế không cập nhật');
      const { data } = db.subOrder.update.mock.calls[0][0];
      expect(data.shipment.update).toMatchObject({ provider: 'SIMULATION' });
      expect(data.history.create).toMatchObject({ status, source: 'MANUAL', actorUserId: staff.userId });
    },
  );

  it('thời gian kẹt tính từ mốc trạng thái gần nhất, không phải lúc tạo vận đơn → 409', async () => {
    const { service, db } = setupFallback({
      status: 'IN_TRANSIT',
      shipment: ahamove('CREATED', 3 * AHAMOVE_FALLBACK_AFTER_MS, 'AHA456'),
      lastEventAgeMs: 5 * 60_000,
    });
    await expect(service.fallbackToSimulation(admin, SUB_ORDER_ID, 'Thử')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(db.subOrder.update).not.toHaveBeenCalled();
  });

  describe('GS-07: READY lúc 10:00 (người bán), Ahamove ACCEPTED lúc 10:55 (trạng thái nội bộ vẫn READY)', () => {
    const vn = (time: string) => new Date(`2026-12-15T${time}+07:00`);
    afterEach(() => jest.useRealTimers());

    function acceptedAt(now: string) {
      jest.useFakeTimers({ now: vn(now) });
      return setupFallback({
        status: 'READY',
        shipment: {
          ...ahamove('CREATED', 0, 'AHA900'),
          createdAt: vn('10:00:00'),
          providerStatusAt: vn('10:55:00'),
        },
        // Mốc lịch sử gần nhất: READY của người bán lúc 10:00.
        lastEventAgeMs: vn(now).getTime() - vn('10:00:00').getTime(),
      });
    }

    it.each(['11:00:00', '11:54:59'])('%s → còn khóa (409), chưa ghi gì', async (now) => {
      const { service, db } = acceptedAt(now);
      await expect(service.fallbackToSimulation(admin, SUB_ORDER_ID, 'Thử')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(db.subOrder.update).not.toHaveBeenCalled();
    });

    it('11:55:00 → được chuyển sang giao mô phỏng', async () => {
      const { service, db } = acceptedAt('11:55:00');
      await service.fallbackToSimulation(admin, SUB_ORDER_ID, 'Ahamove im lặng 1 giờ');
      expect(db.subOrder.update.mock.calls[0][0].data.shipment.update).toMatchObject({ provider: 'SIMULATION' });
    });
  });

  it('Ahamove báo giao thất bại → chuyển ngay, không cần chờ 1 giờ', async () => {
    const { service, db } = setupFallback({
      status: 'DELIVERY_FAILED',
      shipment: ahamove('CREATED', 0, 'AHA789'),
      lastEventAgeMs: 0,
    });
    await service.fallbackToSimulation(admin, SUB_ORDER_ID, 'Giao lại bằng đội nội bộ');
    const { data } = db.subOrder.update.mock.calls[0][0];
    expect(data.shipment.update).toMatchObject({ provider: 'SIMULATION' });
    expect(data.history.create).toMatchObject({ status: 'DELIVERY_FAILED', source: 'MANUAL' });
  });

  it('đơn đã giao xong hoặc không phải vận đơn Ahamove → 409', async () => {
    for (const order of [
      { status: 'DELIVERED', shipment: ahamove('CREATED', 3 * AHAMOVE_FALLBACK_AFTER_MS) },
      { status: 'READY', shipment: { ...ahamove('CREATED', 0), provider: 'SIMULATION' } },
      { status: 'READY', shipment: null },
    ]) {
      const { service, db } = setupFallback(order);
      await expect(service.fallbackToSimulation(admin, SUB_ORDER_ID, 'Thử')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(db.subOrder.update).not.toHaveBeenCalled();
    }
  });

  it('người bán không được dùng lối thoát này → 403', async () => {
    const { service, db } = setupFallback({ status: 'READY', shipment: ahamove('FAILED', 0) });
    await expect(service.fallbackToSimulation(seller, SUB_ORDER_ID, 'Thử')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(db.subOrder.findUnique).not.toHaveBeenCalled();
  });
});

describe('ShipmentsService.update — Green Coins và giới hạn giao lại (UC-08, UC-12)', () => {
  function setupAttempt(status: string, attemptCount: number, to: string) {
    const payment = { method: 'COD', status: 'PENDING' };
    const order = {
      id: SUB_ORDER_ID,
      masterOrderId: MASTER_ORDER_ID,
      status,
      attemptCount,
      shippingMethod: 'STANDARD',
      masterOrder: { userId: 'customer-1', payment },
    };
    const db = {
      $queryRaw: jest.fn(),
      subOrder: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({ masterOrderId: MASTER_ORDER_ID })
          .mockResolvedValueOnce(order),
        update: jest.fn(),
        findMany: jest.fn().mockResolvedValue([{ status: to }, { status: 'PROCESSING' }]),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: SUB_ORDER_ID }),
      },
      masterOrder: { update: jest.fn().mockResolvedValue({ payment: { id: 'payment-1', ...payment } }) },
      payment: { update: jest.fn() },
    };
    Object.assign(db, { $transaction: jest.fn((fn: (client: typeof db) => unknown) => fn(db)) });
    const events = { emitAsync: jest.fn().mockResolvedValue([]) };
    const service = new ShipmentsService(
      db as unknown as PrismaService,
      { enabled: false } as AhamoveDispatchService,
      events as unknown as EventEmitter2,
    );
    return { service, db, events };
  }

  it('giao thành công → phát order.delivered TRONG transaction kèm chủ đơn', async () => {
    const { service, db, events } = setupAttempt('OUT_FOR_DELIVERY', 0, 'DELIVERED');
    await service.update(staff, SUB_ORDER_ID, { expectedStatus: 'OUT_FOR_DELIVERY', status: 'DELIVERED' });
    expect(events.emitAsync).toHaveBeenCalledWith(
      'order.delivered',
      expect.objectContaining({
        tx: db,
        subOrderId: SUB_ORDER_ID,
        masterOrderId: MASTER_ORDER_ID,
        userId: 'customer-1',
      }),
    );
  });

  it('các mốc khác không phát sự kiện cộng điểm', async () => {
    const { service, events } = setupAttempt('IN_TRANSIT', 0, 'OUT_FOR_DELIVERY');
    await service.update(staff, SUB_ORDER_ID, { expectedStatus: 'IN_TRANSIT', status: 'OUT_FOR_DELIVERY' });
    expect(events.emitAsync).not.toHaveBeenCalled();
  });

  it('giao thất bại → tăng attempt_count', async () => {
    const { service, db } = setupAttempt('OUT_FOR_DELIVERY', 1, 'DELIVERY_FAILED');
    await service.update(staff, SUB_ORDER_ID, {
      expectedStatus: 'OUT_FOR_DELIVERY',
      status: 'DELIVERY_FAILED',
    });
    expect(db.subOrder.update.mock.calls[0][0].data).toMatchObject({
      status: 'DELIVERY_FAILED',
      attemptCount: 2,
    });
  });

  it('còn lượt → được giao lại', async () => {
    const { service, db } = setupAttempt('DELIVERY_FAILED', 1, 'IN_TRANSIT');
    await service.update(staff, SUB_ORDER_ID, { expectedStatus: 'DELIVERY_FAILED', status: 'IN_TRANSIT' });
    expect(db.subOrder.update.mock.calls[0][0].data).toMatchObject({ status: 'IN_TRANSIT', attemptCount: 1 });
  });

  it('đã thất bại 2 lần → 400, không cho giao lại', async () => {
    const { service, db } = setupAttempt('DELIVERY_FAILED', 2, 'IN_TRANSIT');
    await expect(
      service.update(staff, SUB_ORDER_ID, { expectedStatus: 'DELIVERY_FAILED', status: 'IN_TRANSIT' }),
    ).rejects.toThrow(BadRequestException);
    expect(db.subOrder.update).not.toHaveBeenCalled();
  });

  it('hủy và hoàn hàng về shop chỉ dành cho Admin/Staff', async () => {
    const { service } = setupAttempt('DELIVERY_FAILED', 2, 'CANCELLED');
    await expect(
      service.update(seller, SUB_ORDER_ID, {
        expectedStatus: 'DELIVERY_FAILED',
        status: 'CANCELLED',
        note: 'Khách từ chối nhận',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('hủy sau giao thất bại bắt buộc ghi lý do', async () => {
    const { service } = setupAttempt('DELIVERY_FAILED', 2, 'CANCELLED');
    await expect(
      service.update(staff, SUB_ORDER_ID, { expectedStatus: 'DELIVERY_FAILED', status: 'CANCELLED' }),
    ).rejects.toThrow(BadRequestException);
  });
});
