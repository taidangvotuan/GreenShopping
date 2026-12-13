import type { MasterOrderStatus, SubOrderStatus } from '../../../generated/prisma/client';

/** UC-12: số lần giao thất bại tối đa của một đơn con (khớp CHECK chk_sub_order_attempt_count). */
export const MAX_DELIVERY_ATTEMPTS = 2;

export const shipmentTransitions: Record<SubOrderStatus, SubOrderStatus[]> = {
  AWAITING_PAYMENT: [],
  PROCESSING: ['READY', 'CANCELLED'],
  READY: ['IN_TRANSIT'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'DELIVERY_FAILED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED'],
  // Giao lại (IN_TRANSIT) khi còn lượt; hết lượt hoặc khách từ chối nhận → hủy và hoàn hàng về shop.
  DELIVERY_FAILED: ['IN_TRANSIT', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

/**
 * Bước chuyển đúng FSM nhưng vi phạm giới hạn giao lại (UC-12): sau MAX_DELIVERY_ATTEMPTS lần thất bại không được
 * đưa đơn đi giao tiếp. Trả về thông điệp lỗi, hoặc null nếu hợp lệ.
 */
export function deliveryAttemptViolation(
  from: SubOrderStatus,
  to: SubOrderStatus,
  attemptCount: number,
): string | null {
  if (from === 'DELIVERY_FAILED' && to === 'IN_TRANSIT' && attemptCount >= MAX_DELIVERY_ATTEMPTS) {
    return `Đơn con đã giao thất bại ${attemptCount} lần (tối đa ${MAX_DELIVERY_ATTEMPTS}). Chỉ có thể hủy và hoàn hàng về shop.`;
  }
  return null;
}

/** Số lần giao thất bại sau bước chuyển: chỉ tăng khi đơn con vào DELIVERY_FAILED. */
export function nextAttemptCount(attemptCount: number, to: SubOrderStatus): number {
  return to === 'DELIVERY_FAILED' ? attemptCount + 1 : attemptCount;
}

/**
 * Trạng thái đơn tổng từ các đơn con. Đơn con CANCELLED không còn ảnh hưởng tiến độ: trước đây
 * 1 đơn con hủy + 1 đơn con DELIVERED làm đơn tổng kẹt ở SHIPPING vĩnh viễn.
 */
export function rollUpOrder(statuses: SubOrderStatus[]): MasterOrderStatus {
  const active = statuses.filter((status) => status !== 'CANCELLED');
  if (statuses.length && !active.length) return 'CANCELLED';
  if (active.length && active.every((status) => status === 'DELIVERED')) return 'COMPLETED';
  if (active.includes('DELIVERY_FAILED')) return 'DELIVERY_ISSUE';
  if (active.some((status) => ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(status))) {
    return 'SHIPPING';
  }
  return 'PROCESSING';
}
