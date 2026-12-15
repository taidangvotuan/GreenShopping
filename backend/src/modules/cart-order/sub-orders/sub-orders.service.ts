import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  DomainEvent,
  type SubOrderCancelledEvent,
} from '../../../common/events/domain-events';
import {
  Prisma,
  type ShipmentEventSource,
  type SubOrderStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { lockMasterOrder, refreshMasterOrder } from '../orders/order-rollup.service';

/** UC-07: khách chỉ tự hủy được đơn con khi người bán chưa xác nhận sẵn sàng giao. */
export const CUSTOMER_CANCELLABLE_STATUSES: readonly SubOrderStatus[] = ['PROCESSING'];

export interface CancelSubOrderInput {
  subOrderId: string;
  actorUserId: string;
  source: ShipmentEventSource;
  reason: string;
}

export async function lockCancellationUsers(
  db: Prisma.TransactionClient,
  ...userIds: [string, ...string[]]
) {
  // Khóa trước đơn tổng để tuần tự với checkout, đồng thời vẫn cho phép vận chuyển ghi khóa ngoại.
  await db.$queryRaw`
    SELECT user_id FROM \`user\` WHERE user_id IN (${Prisma.join(userIds)}) ORDER BY user_id FOR SHARE`;
}

/**
 * Hủy MỘT đơn con trong transaction của bên gọi (bên gọi đã khóa master_order và đã kiểm tra quyền + trạng thái
 * nguồn: khách/người bán → PROCESSING, vận hành → DELIVERY_FAILED theo FSM). Tác dụng phụ trong cùng transaction:
 * - hoàn tồn kho các món của đơn con;
 * - COD còn PENDING → giảm số tiền phải thu; không còn đơn con hiệu lực → hủy giao dịch;
 * - đã thanh toán online (SUCCEEDED) → tạo Refund PENDING chờ Admin xác nhận (chế độ demo, không gọi cổng thật);
 * - phát sub-order.cancelled để Green Coins hoàn phần điểm đã dùng (và thu hồi điểm đã cộng nếu có).
 * Trạng thái đơn tổng do bên gọi tổng hợp lại bằng refreshMasterOrder.
 */
export async function cancelSubOrderInTransaction(
  db: Prisma.TransactionClient,
  events: EventEmitter2,
  input: CancelSubOrderInput,
  now = new Date(),
) {
  const subOrder = await db.subOrder.findUniqueOrThrow({
    where: { id: input.subOrderId },
    select: {
      id: true,
      masterOrderId: true,
      grandTotal: true,
      items: { select: { productId: true, quantity: true } },
      masterOrder: { select: { userId: true, payment: true } },
      history: { where: { status: 'DELIVERED' }, select: { id: true }, take: 1 },
    },
  });

  for (const item of subOrder.items.toSorted((a, b) => a.productId.localeCompare(b.productId))) {
    await db.product.update({
      where: { id: item.productId },
      data: { stock: { increment: item.quantity } },
    });
  }
  await db.subOrder.update({
    where: { id: subOrder.id },
    data: {
      status: 'CANCELLED',
      history: {
        create: {
          status: 'CANCELLED',
          source: input.source,
          actorUserId: input.actorUserId,
          note: input.reason,
        },
      },
    },
  });

  const payment = subOrder.masterOrder.payment;
  let refund: { id: string; amount: Prisma.Decimal; status: string } | null = null;
  if (payment?.method === 'COD') {
    if (payment.status === 'PENDING') {
      const remaining = await db.subOrder.count({
        where: { masterOrderId: subOrder.masterOrderId, status: { not: 'CANCELLED' } },
      });
      if (remaining === 0 || subOrder.grandTotal.gt(0)) {
        await db.payment.update({
          where: { id: payment.id },
          data: {
            amount: { decrement: subOrder.grandTotal },
            ...(remaining === 0
              ? { status: 'CANCELLED', resolvedAt: now, events: { create: { status: 'CANCELLED' } } }
              : {}),
          },
        });
      }
    }
  } else if (payment?.status === 'SUCCEEDED' && subOrder.grandTotal.gt(0)) {
    refund = await db.refund.create({
      data: {
        paymentId: payment.id,
        subOrderId: subOrder.id,
        amount: subOrder.grandTotal,
        reason: input.reason,
        requestedById: input.actorUserId,
      },
      select: { id: true, amount: true, status: true },
    });
  }

  const event: SubOrderCancelledEvent = {
    tx: db,
    subOrderId: subOrder.id,
    masterOrderId: subOrder.masterOrderId,
    userId: subOrder.masterOrder.userId,
    occurredAt: now,
    wasDelivered: subOrder.history.length > 0,
    reason: input.reason,
  };
  await events.emitAsync(DomainEvent.SubOrderCancelled, event);
  return { refund };
}

@Injectable()
export class SubOrdersService {
  constructor(
    private readonly db: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  /** UC-07: khách hủy một đơn con của đơn tổng của mình khi đơn con còn PROCESSING. */
  async cancelByCustomer(userId: string, masterOrderId: string, subOrderId: string, reason: string) {
    const target = await this.db.subOrder.findFirst({
      where: { id: subOrderId, masterOrderId, masterOrder: { userId } },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('Không tìm thấy đơn con của bạn.');

    return this.db.$transaction(
      async (db) => {
        await lockCancellationUsers(db, userId);
        await lockMasterOrder(db, masterOrderId);
        const current = await db.subOrder.findUniqueOrThrow({
          where: { id: subOrderId },
          select: { status: true },
        });
        if (current.status === 'CANCELLED') {
          throw new ConflictException('Đơn con này đã được hủy trước đó.');
        }
        if (!CUSTOMER_CANCELLABLE_STATUSES.includes(current.status)) {
          throw new ConflictException(
            'Chỉ hủy được đơn con khi người bán chưa xác nhận sẵn sàng giao (đang xử lý).',
          );
        }
        const { refund } = await cancelSubOrderInTransaction(db, this.events, {
          subOrderId,
          actorUserId: userId,
          source: 'CUSTOMER',
          reason,
        });
        const orderStatus = await refreshMasterOrder(db, masterOrderId);
        return { subOrderId, status: 'CANCELLED' as const, orderStatus, refund };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async cancelAllByCustomer(userId: string, orderId: string, reason: string) {
    return this.db.$transaction(
      async (db) => {
        await lockCancellationUsers(db, userId);
        const order = await db.masterOrder.findFirst({
          where: { id: orderId, userId },
          select: { id: true },
        });
        if (!order) throw new NotFoundException('Không tìm thấy đơn hàng.');

        await lockMasterOrder(db, order.id);
        const subOrders = await db.subOrder.findMany({
          where: { masterOrderId: order.id },
          orderBy: { id: 'asc' },
          select: { id: true, status: true, items: { select: { productId: true } } },
        });
        if (
          !subOrders.length ||
          subOrders.some(({ status }) => !CUSTOMER_CANCELLABLE_STATUSES.includes(status))
        ) {
          throw new ConflictException('Chỉ hủy được toàn bộ đơn hàng khi mọi đơn con còn đang xử lý.');
        }

        // Khóa sản phẩm theo thứ tự chung với checkout trước khi hoàn kho từng đơn con.
        const productIds = [
          ...new Set(subOrders.flatMap(({ items }) => items.map(({ productId }) => productId))),
        ];
        if (productIds.length) {
          await db.$queryRaw`
            SELECT product_id FROM product
            WHERE product_id IN (${Prisma.join(productIds)})
            ORDER BY product_id FOR UPDATE`;
        }

        const now = new Date();
        for (const { id: subOrderId } of subOrders) {
          await cancelSubOrderInTransaction(
            db,
            this.events,
            { subOrderId, actorUserId: userId, source: 'CUSTOMER', reason },
            now,
          );
        }
        const status = await refreshMasterOrder(db, order.id);
        return { orderId: order.id, status };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 },
    );
  }
}
