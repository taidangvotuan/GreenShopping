import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Prisma,
  type LateVnpayResolution,
  type Payment,
  type PaymentStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { lockCustomer } from '../../cart-order/cart/cart.service';
import { GreenPointLedgerService } from '../../green-coins/points/green-point-ledger.service';
import { releaseRedemption } from '../../promotion/promotions/release-redemption';
import {
  VnpaySandboxAdapter,
  type VnpayCallback,
} from './vnpay-sandbox.adapter';

export const PAYMENT_WINDOW_MS = 15 * 60_000;
/** GS-06: người đã ghi nhận xử lý ca VNPAY xác nhận muộn, trả kèm giao dịch cho màn quản trị. */
const lateResolverInclude = { lateResolvedBy: { select: { id: true, fullName: true } } } as const;
export const VNPAY_NOTIFICATION_GRACE_MS = 5 * 60_000;
export type MockPaymentOutcome = 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
type OnlinePaymentOutcome = MockPaymentOutcome | 'EXPIRED';

const VNPAY_IPN_RESPONSES = {
  '00': 'Confirm Success',
  '01': 'Order not found',
  '02': 'Order already confirmed',
  '04': 'Invalid amount',
  '97': 'Invalid signature',
  '99': 'Unknown error',
} as const;
type VnpayIpnCode = keyof typeof VNPAY_IPN_RESPONSES;
// Mã IPN xác nhận việc xử lý thông báo, kể cả khi khách hủy hoặc đơn đã hết hạn.
type VnpayCallbackResult = { code: VnpayIpnCode; paid: boolean };

/** NV-01: thông báo khi cổng thanh toán mô phỏng bị tắt (PAYMENT_MOCK_ENABLED khác "true"). */
export const MOCK_PAYMENT_DISABLED_MESSAGE =
  'Cổng thanh toán mô phỏng không khả dụng trong môi trường này.';

export async function clearPurchasedCartItems(
  db: Prisma.TransactionClient,
  userId: string,
  orderId: string,
) {
  const items = await db.orderItem.findMany({
    where: { subOrder: { masterOrderId: orderId }, sourceCartItemId: { not: null } },
    select: { sourceCartItemId: true, sourceCartRevision: true },
  });
  if (items.length) {
    await db.cartItem.deleteMany({
      where: {
        cart: { userId },
        OR: items.map((item) => ({
          id: item.sourceCartItemId!,
          revision: item.sourceCartRevision!,
        })),
      },
    });
  }
}

export async function recordPaymentStatus(
  db: Prisma.TransactionClient,
  paymentId: string,
  status: PaymentStatus,
  now = new Date(),
  vnpayTransactionNo?: string,
) {
  return db.payment.update({
    where: { id: paymentId },
    data: {
      status,
      resolvedAt: now,
      events: { create: { status } },
      ...(vnpayTransactionNo ? { vnpayTransactionNo } : {}),
    },
  });
}

/** Cùng cách phân loại COD cũ trên màn đối soát và màn giám sát đơn hàng. */
export function paymentStatusWhere(status?: PaymentStatus): Prisma.PaymentWhereInput {
  const legacyCodAwaitingReconciliation: Prisma.PaymentWhereInput = {
    method: 'COD',
    status: 'SUCCEEDED',
    amount: { gt: 0 },
    codReconciledAt: null,
  };
  if (status === 'PENDING_MANUAL_RECONCILIATION') {
    return { OR: [{ status }, legacyCodAwaitingReconciliation] };
  }
  if (status === 'SUCCEEDED') return { status, NOT: legacyCodAwaitingReconciliation };
  return { status };
}

@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsService.name);
  private timer?: ReturnType<typeof setInterval>;
  private sweeping = false;
  /**
   * SECURITY (NV-01): cổng mô phỏng chỉ hoạt động khi PAYMENT_MOCK_ENABLED=true (mặc định false).
   * Bộ quét giao dịch hết hạn hoàn kho/điểm, kể cả khi cổng tương ứng đã tắt.
   */
  readonly mockEnabled: boolean;

  constructor(
    private readonly db: PrismaService,
    config: ConfigService,
    private readonly vnpay: VnpaySandboxAdapter,
    private readonly ledger: GreenPointLedgerService,
  ) {
    this.mockEnabled = config.get<boolean>('PAYMENT_MOCK_ENABLED') === true;
  }

  get vnpayEnabled(): boolean {
    return this.vnpay.enabled;
  }

  onModuleInit() {
    this.timer = setInterval(() => void this.sweepExpired(), 15_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async sweepExpired() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      await this.expirePending();
    } catch (error) {
      this.logger.error('Không thể cập nhật các giao dịch hết hạn', error);
    } finally {
      this.sweeping = false;
    }
  }

  async expirePending(userId?: string, id?: string) {
    const now = new Date();
    const pending = await this.db.payment.findMany({
      where: {
        status: 'PENDING',
        OR: [
          { method: 'MOCK', expiresAt: { lte: now } },
          {
            method: 'VNPAY',
            expiresAt: {
              lte: new Date(now.getTime() - VNPAY_NOTIFICATION_GRACE_MS),
            },
          },
        ],
        masterOrder: { id, userId },
      },
      select: {
        method: true,
        masterOrder: { select: { userId: true, id: true } },
      },
      orderBy: { expiresAt: 'asc' },
      take: 100,
    });
    for (const { method, masterOrder } of pending) {
      await this.resolveOnline(
        masterOrder.userId,
        masterOrder.id,
        method === 'VNPAY' ? 'VNPAY' : 'MOCK',
      );
    }
  }

  async createVnpayUrl(userId: string, orderId: string, ipAddress: string) {
    this.requireVnpay();
    await this.expirePending(userId, orderId);
    const order = await this.db.masterOrder.findFirst({
      where: { id: orderId, userId },
      select: { status: true, payment: true },
    });
    const payment = order?.payment;
    if (payment?.method !== 'VNPAY') {
      throw new NotFoundException(
        'Không tìm thấy giao dịch VNPAY của đơn hàng.',
      );
    }
    if (
      order?.status !== 'AWAITING_PAYMENT' ||
      payment.status !== 'PENDING' ||
      !payment.expiresAt ||
      payment.expiresAt.getTime() <= Date.now()
    ) {
      throw new ConflictException(
        'Đơn hàng đã có kết quả hoặc đã hết hạn thanh toán VNPAY.',
      );
    }

    return {
      url: this.vnpay.createPaymentUrl({
        orderId,
        amount: payment.amount.toFixed(0),
        createdAt: payment.createdAt,
        expiresAt: payment.expiresAt,
        ipAddress,
      }),
    };
  }

  /**
   * Trình duyệt quay về từ VNPAY. Return mang cùng bộ tham số có chữ ký HMAC như IPN, nên kết quả
   * có chữ ký hợp lệ được ghi nhận ngay qua cùng luồng idempotent với IPN: demo trên máy cá nhân
   * không cần đường hầm công khai (ngrok). IPN đến sau (nếu có) chỉ nhận RspCode 02.
   */
  async vnpayReturnUrl(query: Record<string, unknown>): Promise<string> {
    this.requireVnpay();
    const callback = this.vnpay.verifyCallback(query);
    if (callback) {
      try {
        const result = await this.applyVnpayCallback(callback);
        if (result.paid) return this.vnpay.homeUrl();
      } catch {
        // Không chặn trình duyệt: trang kết quả vẫn tự cập nhật khi IPN tới.
        this.logger.error('Không thể ghi nhận kết quả VNPAY Sandbox từ Return URL.');
      }
    }
    return this.vnpay.resultUrl(callback?.orderId);
  }

  async vnpayIpn(query: Record<string, unknown>) {
    this.requireVnpay();
    const callback = this.vnpay.verifyCallback(query);
    let code: VnpayIpnCode = '97';
    if (callback) {
      try {
        code = (await this.applyVnpayCallback(callback)).code;
      } catch {
        this.logger.error('Không thể ghi nhận thông báo từ VNPAY Sandbox.');
        code = '99';
      }
    }
    return { RspCode: code, Message: VNPAY_IPN_RESPONSES[code] };
  }

  private requireVnpay() {
    if (!this.vnpayEnabled) throw new NotFoundException();
  }

  private async applyVnpayCallback(
    callback: VnpayCallback,
  ): Promise<VnpayCallbackResult> {
    const orderId = callback.orderId;
    const owner = await this.db.masterOrder.findUnique({
      where: { id: orderId },
      select: { userId: true },
    });
    if (!owner) return { code: '01', paid: false };
    const { userId } = owner;

    return this.db.$transaction(
      async (db): Promise<VnpayCallbackResult> => {
        await lockCustomer(db, userId);
        const order = await db.masterOrder.findFirst({
          where: { id: orderId, userId },
          include: { payment: true },
        });
        const payment = order?.payment;
        if (!order || payment?.method !== 'VNPAY') return { code: '01', paid: false };
        if (payment.amount.toFixed(0) !== callback.amount) return { code: '04', paid: false };

        const now = new Date();
        const expired = this.isExpired(payment, now);
        const pending =
          payment.status === 'PENDING' && order.status === 'AWAITING_PAYMENT';
        if (!pending || expired) {
          if (pending && expired)
            await this.settleOnline(db, order, payment, 'EXPIRED', now);
          if (
            callback.outcome === 'SUCCEEDED' &&
            callback.transactionNo &&
            payment.status !== 'SUCCEEDED' &&
            !payment.vnpayTransactionNo
          ) {
            // Thanh toán đến sau khi hoàn kho/điểm cần được đối chiếu tại VNPAY. Đơn giữ nguyên trạng thái.
            await db.payment.update({
              where: { id: payment.id },
              data: { vnpayTransactionNo: callback.transactionNo },
            });
            await db.auditLog.create({
              data: {
                action: 'VNPAY_LATE_SUCCESS',
                entityType: 'PAYMENT',
                entityId: payment.id,
                newValue: {
                  orderId,
                  transactionNo: callback.transactionNo,
                  amount: callback.amount,
                },
              },
            });
          }
          return { code: '02', paid: payment.status === 'SUCCEEDED' };
        }
        if (
          !callback.outcome ||
          (callback.outcome === 'SUCCEEDED' && !callback.transactionNo)
        ) {
          return { code: '99', paid: false };
        }

        const settled = await this.settleOnline(
          db,
          order,
          payment,
          callback.outcome,
          now,
          callback.outcome === 'SUCCEEDED'
            ? (callback.transactionNo ?? undefined)
            : undefined,
        );
        return { code: '00', paid: settled.status === 'SUCCEEDED' };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async manage(page: number, status?: PaymentStatus) {
    await this.expirePending();
    const where = paymentStatusWhere(status);
    const [items, total] = await this.db.$transaction([
      this.db.payment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 25,
        skip: (page - 1) * 25,
        include: {
          masterOrder: {
            select: {
              id: true,
              recipientName: true,
              status: true,
              subOrders: {
                where: { shipment: { provider: 'AHAMOVE_STAGING' } },
                select: { id: true },
                take: 1,
              },
            },
          },
          events: { select: { id: true, status: true, createdAt: true }, orderBy: { id: 'asc' } },
          ...lateResolverInclude,
        },
      }),
      this.db.payment.count({ where }),
    ]);
    return {
      items: items.map(({ masterOrder: { subOrders, ...masterOrder }, ...payment }) => ({
        ...payment,
        masterOrder,
        hasStagingShipment: subOrders.length > 0,
      })),
      total,
      pageSize: 25,
    };
  }

  reconcileCod(orderId: string, actorUserId: string) {
    return this.db.$transaction(
      async (db) => {
        // Khóa cùng đơn tổng với cập nhật vận chuyển để kiểm tra trạng thái mới nhất.
        await db.$queryRaw`SELECT master_order_id FROM master_order WHERE master_order_id = ${orderId} FOR UPDATE`;
        const order = await db.masterOrder.findUnique({
          where: { id: orderId },
          select: {
            status: true,
            payment: true,
            subOrders: { select: { status: true, shipment: { select: { provider: true } } } },
          },
        });
        const payment = order?.payment;
        if (!payment || payment.method !== 'COD') {
          throw new NotFoundException('Không tìm thấy giao dịch COD của đơn hàng.');
        }
        if (payment.codReconciledAt) return payment;
        // Đơn con đã hủy (UC-07) không thu tiền: chỉ xét các đơn con còn hiệu lực.
        const activeSubOrders = order.subOrders.filter((subOrder) => subOrder.status !== 'CANCELLED');
        if (
          order.status !== 'COMPLETED' ||
          !activeSubOrders.length ||
          activeSubOrders.some((subOrder) =>
            subOrder.status !== 'DELIVERED' || subOrder.shipment?.provider === 'AHAMOVE_STAGING',
          ) ||
          payment.amount.isZero() ||
          !['PENDING_MANUAL_RECONCILIATION', 'SUCCEEDED'].includes(payment.status)
        ) {
          throw new ConflictException('Đơn hàng này chưa đủ điều kiện đối soát COD.');
        }

        const now = new Date();
        const reconciled = await db.payment.update({
          where: { id: payment.id },
          data: {
            status: 'SUCCEEDED',
            resolvedAt: payment.resolvedAt ?? now,
            codReconciledAt: now,
            events: { create: { status: 'SUCCEEDED' } },
          },
        });
        await db.auditLog.create({
          data: {
            actorUserId,
            action: 'COD_RECONCILIATION',
            entityType: 'PAYMENT',
            entityId: payment.id,
            oldValue: { status: payment.status },
            newValue: {
              status: reconciled.status,
              codReconciledAt: now.toISOString(),
              amount: payment.amount.toString(),
            },
          },
        });
        return reconciled;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  /**
   * GS-06: Admin ghi nhận đã xử lý ca VNPAY báo thành công sau khi đơn đã hết hạn / bị hủy (đã hoàn kho, hoàn
   * điểm). Chỉ lưu kết quả, ghi chú, người và thời điểm; payment và đơn giữ nguyên trạng thái, không tự giao lại.
   * Gọi lại với cùng kết quả → trả bản ghi cũ, không ghi nhật ký lần hai; đổi kết quả sau khi đã đóng → 409.
   */
  resolveLateVnpay(
    orderId: string,
    actorUserId: string,
    input: { result: LateVnpayResolution; note: string },
  ) {
    return this.db.$transaction(
      async (db) => {
        // Khóa đơn tổng như đối soát COD: hai Admin bấm cùng lúc thì người sau thấy kết quả của người trước.
        await db.$queryRaw`SELECT master_order_id FROM master_order WHERE master_order_id = ${orderId} FOR UPDATE`;
        const payment = await db.payment.findUnique({ where: { masterOrderId: orderId } });
        if (!payment || payment.method !== 'VNPAY') {
          throw new NotFoundException('Không tìm thấy giao dịch VNPAY của đơn hàng.');
        }
        if (!payment.vnpayTransactionNo || payment.status === 'SUCCEEDED') {
          throw new ConflictException('Giao dịch này không có xác nhận VNPAY đến muộn cần xử lý.');
        }
        if (payment.lateResolution) {
          if (payment.lateResolution !== input.result) {
            throw new ConflictException('Ca VNPAY xác nhận muộn này đã được ghi nhận với kết quả khác.');
          }
          return db.payment.findUniqueOrThrow({ where: { id: payment.id }, include: lateResolverInclude });
        }

        const resolved = await db.payment.update({
          where: { id: payment.id },
          data: {
            lateResolution: input.result,
            lateResolutionNote: input.note,
            lateResolvedById: actorUserId,
            lateResolvedAt: new Date(),
          },
          include: lateResolverInclude,
        });
        await db.auditLog.create({
          data: {
            actorUserId,
            action: 'VNPAY_LATE_RESOLVED',
            entityType: 'PAYMENT',
            entityId: payment.id,
            oldValue: { status: payment.status, lateResolution: null },
            newValue: {
              status: payment.status,
              lateResolution: input.result,
              vnpayTransactionNo: payment.vnpayTransactionNo,
              amount: payment.amount.toString(),
            },
            note: input.note,
          },
        });
        return resolved;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  resolve(userId: string, orderId: string, outcome?: MockPaymentOutcome) {
    return this.resolveOnline(userId, orderId, 'MOCK', outcome);
  }

  private isExpired(payment: Payment, now: Date): boolean {
    const grace = payment.method === 'VNPAY' ? VNPAY_NOTIFICATION_GRACE_MS : 0;
    return (
      payment.expiresAt !== null &&
      payment.expiresAt.getTime() + grace <= now.getTime()
    );
  }

  private resolveOnline(
    userId: string,
    orderId: string,
    method: 'MOCK' | 'VNPAY',
    outcome?: MockPaymentOutcome,
  ) {
    return this.db.$transaction(
      async (db) => {
        await lockCustomer(db, userId);
        const order = await db.masterOrder.findFirst({
          where: { id: orderId, userId },
          include: { payment: true },
        });
        if (!order?.payment || order.payment.method !== method) {
          throw new NotFoundException(
            'Không tìm thấy giao dịch online của đơn hàng.',
          );
        }
        const payment = order.payment;
        if (payment.status !== 'PENDING') return payment;

        const now = new Date();
        const status = this.isExpired(payment, now) ? 'EXPIRED' : outcome;
        if (!status) return payment;
        return this.settleOnline(db, order, payment, status, now);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  private async settleOnline(
    db: Prisma.TransactionClient,
    order: { id: string; userId: string; pointsUsed: number },
    payment: Payment,
    status: OnlinePaymentOutcome,
    now: Date,
    vnpayTransactionNo?: string,
  ) {
    const { userId, id: orderId } = order;
    const succeeded = status === 'SUCCEEDED';
    const subStatus = succeeded ? 'PROCESSING' : 'CANCELLED';
    const subOrders = await db.subOrder.findMany({
      where: { masterOrderId: orderId },
      include: { items: true },
    });

    if (succeeded) {
      await clearPurchasedCartItems(db, userId, orderId);
    } else {
      await releaseRedemption(db, orderId);
      const items = subOrders.flatMap((subOrder) => subOrder.items);
      for (const item of items.toSorted((a, b) =>
        a.productId.localeCompare(b.productId),
      )) {
        await db.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }
      if (order.pointsUsed) {
        // Sổ cái Green Coins: hoàn toàn bộ điểm đã trừ khi đặt hàng (khóa spend-refund:{orderId}).
        await this.ledger.credit(db, {
          userId,
          points: order.pointsUsed,
          type: 'REFUND',
          idempotencyKey: `spend-refund:${orderId}`,
          masterOrderId: orderId,
          note: `Hoàn điểm do thanh toán ${status === 'EXPIRED' ? 'hết hạn' : 'không thành công'}`,
        });
      }
    }

    await db.masterOrder.update({
      where: { id: orderId },
      data: { status: subStatus },
    });
    await db.subOrder.updateMany({
      where: { masterOrderId: orderId },
      data: { status: subStatus },
    });
    await db.orderStatusEvent.createMany({
      data: subOrders.map(({ id }) => ({ subOrderId: id, status: subStatus })),
    });
    return recordPaymentStatus(db, payment.id, status, now, vnpayTransactionNo);
  }
}
