import type { Prisma } from '../../generated/prisma/client';

/**
 * Hợp đồng sự kiện miền giữa các module (chốt Day 1 của kế hoạch nước rút).
 *
 * Bên phát (cart-order, shipment-carbon) gọi `await events.emitAsync(TÊN, payload)` NGAY TRONG transaction đang mở
 * và truyền `tx` qua payload. Bên nghe (green-coins) khai báo `@OnEvent(TÊN, LISTEN_IN_TRANSACTION)` và ghi bằng
 * chính `tx` đó → trạng thái đơn và bút toán điểm cùng commit hoặc cùng rollback. Listener lỗi → transaction rollback
 * (suppressErrors: false), nên không có đơn DELIVERED mà thiếu điểm hay ngược lại.
 * Lặp lại thao tác/webhook vẫn an toàn vì sổ cái chặn trùng bằng idempotency_key.
 */
export const DomainEvent = {
  /** Một đơn con vừa chuyển sang DELIVERED (UC-08: cộng Green Coins). */
  SubOrderDelivered: 'order.delivered',
  /** Một đơn con vừa chuyển sang CANCELLED sau khi đã thanh toán/xác nhận (UC-07: hoàn điểm đã dùng). */
  SubOrderCancelled: 'sub-order.cancelled',
} as const;

export type DomainEventName = (typeof DomainEvent)[keyof typeof DomainEvent];

/** Tùy chọn @OnEvent bắt buộc cho listener ghi dữ liệu trong transaction của bên phát. */
export const LISTEN_IN_TRANSACTION = { async: false, suppressErrors: false } as const;

interface SubOrderEventBase {
  /** Transaction của bên phát — listener PHẢI dùng tx này, không mở transaction mới. */
  tx: Prisma.TransactionClient;
  subOrderId: string;
  masterOrderId: string;
  /** Chủ đơn (CUSTOMER). */
  userId: string;
  occurredAt: Date;
}

export type SubOrderDeliveredEvent = SubOrderEventBase;

export interface SubOrderCancelledEvent extends SubOrderEventBase {
  /** Đơn con đã DELIVERED trước đó hay chưa (để thu hồi điểm đã cộng nếu có). */
  wasDelivered: boolean;
  reason: string;
}
