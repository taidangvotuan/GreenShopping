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

/**
 * Hủy MỘT đơn con trong transaction của bên gọi (bên gọi đã khóa master_order và đã kiểm tra quyền + trạng thái
 * nguồn: khách → PROCESSING, vận hành → DELIVERY_FAILED theo FSM). Tác dụng phụ trong cùng transaction:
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
  if (payment && subOrder.grandTotal.gt(0)) {
    if (payment.method === 'COD') {
      if (payment.status === 'PENDING') {
        const remaining = await db.subOrder.count({
          where: { masterOrderId: subOrder.masterOrderId, status: { not: 'CANCELLED' } },
        });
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
    } else if (payment.status === 'SUCCEEDED') {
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
}
