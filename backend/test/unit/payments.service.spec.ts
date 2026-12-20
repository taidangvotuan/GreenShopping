import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { PaymentsController } from '../../src/modules/payment-refund/payments/payments.controller';
import {
  PaymentsService,
  VNPAY_NOTIFICATION_GRACE_MS,
} from '../../src/modules/payment-refund/payments/payments.service';
import { VnpaySandboxAdapter } from '../../src/modules/payment-refund/payments/vnpay-sandbox.adapter';
import type { GreenPointLedgerService } from '../../src/modules/green-coins/points/green-point-ledger.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const USER_ID = '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11';
const ORDER_ID = '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f';

const configWith = (values: Record<string, unknown>) =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;
const disabledVnpay = { enabled: false } as VnpaySandboxAdapter;
const ledgerMock = () => ({ credit: jest.fn().mockResolvedValue({ applied: true }), debit: jest.fn() });

function pendingPayment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'payment-1',
    method: 'MOCK',
    status: 'PENDING',
    expiresAt: new Date(Date.now() + 10 * 60_000),
    ...overrides,
  };
}

function setup(
  payment: Record<string, unknown> | null = pendingPayment(),
  pointsUsed = 0,
  adapter = disabledVnpay,
) {
  const tx = {
    $queryRaw: jest.fn(),
    masterOrder: {
      findFirst: jest.fn().mockResolvedValue({
        id: ORDER_ID,
        userId: USER_ID,
        status: 'AWAITING_PAYMENT',
        pointsUsed,
        payment,
      }),
      update: jest.fn(),
    },
    subOrder: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'sub-b', items: [{ productId: 'product-b', quantity: 1 }] },
        { id: 'sub-a', items: [{ productId: 'product-a', quantity: 2 }] },
      ]),
      updateMany: jest.fn(),
    },
    orderItem: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { sourceCartItemId: 'cart-item-1', sourceCartRevision: 3 },
        ]),
    },
    cartItem: { deleteMany: jest.fn() },
    product: { update: jest.fn() },
    promotionRedemption: { updateMany: jest.fn() },
    orderStatusEvent: { createMany: jest.fn() },
    payment: {
      update: jest.fn((args: { data: { status: string } }) => args.data),
    },
    auditLog: { create: jest.fn() },
  };
  const db = {
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    masterOrder: {
      findUnique: jest.fn().mockResolvedValue({ userId: USER_ID }),
    },
  };
  const ledger = ledgerMock();
  const service = new PaymentsService(
    db as unknown as PrismaService,
    configWith({ PAYMENT_MOCK_ENABLED: true }),
    adapter,
    ledger as unknown as GreenPointLedgerService,
  );
  return { service, tx, ledger };
}

describe('PAYMENT_MOCK_ENABLED (NV-01)', () => {
  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])('cấu hình %s → mockEnabled=%s (mặc định tắt)', (flag, expected) => {
    const service = new PaymentsService(
      {} as PrismaService,
      configWith({ PAYMENT_MOCK_ENABLED: flag }),
      disabledVnpay,
      ledgerMock() as unknown as GreenPointLedgerService,
    );
    expect(service.mockEnabled).toBe(expected);
  });

  it('cờ tắt → POST /payments/:orderId/mock-result trả 404 và không chạm giao dịch', () => {
    const service = { mockEnabled: false, resolve: jest.fn() };
    const controller = new PaymentsController(service as unknown as PaymentsService);

    expect(() => controller.mockResult(USER_ID, ORDER_ID, { outcome: 'SUCCEEDED' })).toThrow(
      NotFoundException,
    );
    expect(service.resolve).not.toHaveBeenCalled();
  });

  it('cờ bật → chuyển kết quả mock cho PaymentsService.resolve', async () => {
    const service = { mockEnabled: true, resolve: jest.fn().mockResolvedValue({ status: 'FAILED' }) };
    const controller = new PaymentsController(service as unknown as PaymentsService);

    await expect(controller.mockResult(USER_ID, ORDER_ID, { outcome: 'FAILED' })).resolves.toEqual({
      status: 'FAILED',
    });
    expect(service.resolve).toHaveBeenCalledWith(USER_ID, ORDER_ID, 'FAILED');
  });
});

describe('PaymentsService.vnpayIpn', () => {
  it('ghi nhận giao dịch thành công đến muộn một lần, hoàn giữ kho và điểm theo trạng thái hết hạn', async () => {
    const transactionNo = '12345678';
    const adapter = {
      enabled: true,
      verifyCallback: jest.fn().mockReturnValue({
        orderId: ORDER_ID,
        amount: '100000',
        outcome: 'SUCCEEDED',
        transactionNo,
      }),
    } as unknown as VnpaySandboxAdapter;
    const payment = pendingPayment({
      method: 'VNPAY',
      amount: { toFixed: () => '100000' },
      expiresAt: new Date(Date.now() - VNPAY_NOTIFICATION_GRACE_MS - 1000),
      vnpayTransactionNo: null,
    });
    const { service, tx, ledger } = setup(payment, 15, adapter);

    await expect(service.vnpayIpn({})).resolves.toMatchObject({
      RspCode: '02',
    });
    expect(tx.masterOrder.update).toHaveBeenCalledWith({
      where: { id: ORDER_ID },
      data: { status: 'CANCELLED' },
    });
    expect(tx.payment.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'payment-1' },
      data: {
        status: 'EXPIRED',
        resolvedAt: expect.any(Date),
        events: { create: { status: 'EXPIRED' } },
      },
    });
    expect(tx.payment.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'payment-1' },
      data: { vnpayTransactionNo: transactionNo },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: {
        action: 'VNPAY_LATE_SUCCESS',
        entityType: 'PAYMENT',
        entityId: 'payment-1',
        newValue: { orderId: ORDER_ID, transactionNo, amount: '100000' },
      },
    });

    tx.masterOrder.findFirst.mockResolvedValue({
      id: ORDER_ID,
      userId: USER_ID,
      status: 'CANCELLED',
      pointsUsed: 15,
      payment: {
        ...payment,
        status: 'EXPIRED',
        vnpayTransactionNo: transactionNo,
      },
    });
    await expect(service.vnpayIpn({})).resolves.toMatchObject({
      RspCode: '02',
    });
    expect(tx.payment.update).toHaveBeenCalledTimes(2);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
    expect(tx.product.update).toHaveBeenCalledTimes(2);
    expect(ledger.credit).toHaveBeenCalledTimes(1);
    expect(tx.cartItem.deleteMany).not.toHaveBeenCalled();
  });
});

describe('PaymentsService.vnpayReturnUrl', () => {
  const HOME_URL = 'https://shop.example.test/';
  const RESULT_URL = `https://shop.example.test/checkout/result?order=${ORDER_ID}&vnpayReturn=1`;
  const ORDERS_URL = 'https://shop.example.test/orders';

  function returnAdapter(callback: unknown) {
    return {
      enabled: true,
      verifyCallback: jest.fn().mockReturnValue(callback),
      homeUrl: () => HOME_URL,
      resultUrl: jest.fn((orderId?: string) => (orderId ? RESULT_URL : ORDERS_URL)),
    } as unknown as VnpaySandboxAdapter;
  }
  const vnpayPayment = () =>
    pendingPayment({ method: 'VNPAY', amount: { toFixed: () => '100000' }, vnpayTransactionNo: null });

  it('ghi nhận thanh toán thành công rồi chuyển về trang chủ mà không cần IPN', async () => {
    const adapter = returnAdapter({
      orderId: ORDER_ID,
      amount: '100000',
      outcome: 'SUCCEEDED',
      transactionNo: '14000001',
    });
    const { service, tx } = setup(vnpayPayment(), 0, adapter);

    await expect(service.vnpayReturnUrl({})).resolves.toBe(HOME_URL);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.payment.update).toHaveBeenCalledWith({
      where: { id: 'payment-1' },
      data: expect.objectContaining({ status: 'SUCCEEDED', vnpayTransactionNo: '14000001' }),
    });
    expect(tx.masterOrder.update).toHaveBeenCalledWith({
      where: { id: ORDER_ID },
      data: { status: 'PROCESSING' },
    });
  });

  it.each(['CANCELLED', 'FAILED', null])('giữ trang kết quả khi VNPAY trả về %s', async (outcome) => {
    const adapter = returnAdapter({ orderId: ORDER_ID, amount: '100000', outcome, transactionNo: null });
    const { service, tx } = setup(vnpayPayment(), 0, adapter);

    await expect(service.vnpayReturnUrl({})).resolves.toBe(RESULT_URL);
    expect(tx.cartItem.deleteMany).not.toHaveBeenCalled();
  });

  it('sai chữ ký → chỉ chuyển hướng, không chạm cơ sở dữ liệu', async () => {
    const { service, tx } = setup(vnpayPayment(), 0, returnAdapter(null));

    await expect(service.vnpayReturnUrl({})).resolves.toBe(ORDERS_URL);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.payment.update).not.toHaveBeenCalled();
  });

  it('lỗi khi ghi nhận → vẫn chuyển trình duyệt về trang kết quả để chờ IPN', async () => {
    const adapter = returnAdapter({
      orderId: ORDER_ID,
      amount: '100000',
      outcome: 'SUCCEEDED',
      transactionNo: '14000001',
    });
    const { service, tx } = setup(vnpayPayment(), 0, adapter);
    tx.masterOrder.findFirst.mockRejectedValue(new Error('db down'));

    await expect(service.vnpayReturnUrl({})).resolves.toBe(RESULT_URL);
  });
});

describe('PaymentsService.resolve', () => {
  it('SUCCEEDED: khóa theo khách, xóa dòng giỏ đã mua, đơn → PROCESSING, ghi sự kiện thanh toán', async () => {
    const { service, tx } = setup();

    await expect(service.resolve(USER_ID, ORDER_ID, 'SUCCEEDED')).resolves.toMatchObject({
      status: 'SUCCEEDED',
    });

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.cartItem.deleteMany).toHaveBeenCalledWith({
      where: { cart: { userId: USER_ID }, OR: [{ id: 'cart-item-1', revision: 3 }] },
    });
    expect(tx.masterOrder.update).toHaveBeenCalledWith({
      where: { id: ORDER_ID },
      data: { status: 'PROCESSING' },
    });
    expect(tx.payment.update).toHaveBeenCalledWith({
      where: { id: 'payment-1' },
      data: { status: 'SUCCEEDED', resolvedAt: expect.any(Date), events: { create: { status: 'SUCCEEDED' } } },
    });
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it('FAILED: hoàn tồn kho từng dòng (theo thứ tự productId), hoàn Điểm xanh qua sổ cái, đơn → CANCELLED', async () => {
    const { service, tx, ledger } = setup(pendingPayment(), 15);

    await service.resolve(USER_ID, ORDER_ID, 'FAILED');

    expect(tx.product.update.mock.calls.map(([args]) => args)).toEqual([
      { where: { id: 'product-a' }, data: { stock: { increment: 2 } } },
      { where: { id: 'product-b' }, data: { stock: { increment: 1 } } },
    ]);
    expect(ledger.credit).toHaveBeenCalledWith(tx, {
      userId: USER_ID,
      points: 15,
      type: 'REFUND',
      idempotencyKey: `spend-refund:${ORDER_ID}`,
      masterOrderId: ORDER_ID,
      note: 'Hoàn điểm do thanh toán không thành công',
    });
    expect(tx.subOrder.updateMany).toHaveBeenCalledWith({
      where: { masterOrderId: ORDER_ID },
      data: { status: 'CANCELLED' },
    });
    expect(tx.cartItem.deleteMany).not.toHaveBeenCalled();
  });

  it('quá hạn thanh toán → EXPIRED dù client gửi SUCCEEDED', async () => {
    const { service, tx } = setup(pendingPayment({ expiresAt: new Date(Date.now() - 1_000) }));

    await expect(service.resolve(USER_ID, ORDER_ID, 'SUCCEEDED')).resolves.toMatchObject({
      status: 'EXPIRED',
    });
    expect(tx.product.update).toHaveBeenCalled();
  });

  it('giao dịch đã có kết quả → trả nguyên trạng, không ghi lặp (idempotent)', async () => {
    const settled = pendingPayment({ status: 'FAILED' });
    const { service, tx } = setup(settled);

    await expect(service.resolve(USER_ID, ORDER_ID, 'SUCCEEDED')).resolves.toBe(settled);
    expect(tx.payment.update).not.toHaveBeenCalled();
    expect(tx.masterOrder.update).not.toHaveBeenCalled();
  });

  it.each([
    ['không có giao dịch (đơn của khách khác / không tồn tại)', null],
    ['giao dịch COD', pendingPayment({ method: 'COD' })],
    ['giao dịch VNPAY', pendingPayment({ method: 'VNPAY' })],
  ])('%s → 404', async (_label, payment) => {
    const { service } = setup(payment);

    await expect(service.resolve(USER_ID, ORDER_ID, 'SUCCEEDED')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
