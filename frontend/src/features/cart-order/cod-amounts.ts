import type { PaymentSummary } from './types';

/** Ba dòng tiền của đơn COD đã hủy một phần (GS-02). */
export interface CodAmounts {
  /** Tổng lúc đặt (grandTotal của đơn tổng). */
  original: number;
  /** Phần của các đơn con đã hủy, không thu nữa. */
  cancelled: number;
  /** Số COD hiện hành (payment.amount), backend trừ dần sau mỗi lần hủy đơn con. */
  remaining: number;
  /** Chưa giao hoặc đã hủy hết → "Còn phải thu"; đã giao (chờ đối soát hoặc đã đối soát) → "Thu khi nhận hàng". */
  remainingLabel: 'Còn phải thu' | 'Thu khi nhận hàng';
}

/**
 * GS-02: đơn COD có đơn con bị hủy → tách tổng ban đầu, phần đã hủy và số còn phải thu.
 * Đơn online, hoặc COD chưa hủy phần nào → null để giao diện giữ một dòng tổng như cũ.
 */
export function codAmounts(order: {
  grandTotal: number | string;
  payment: Pick<PaymentSummary, 'method' | 'status' | 'amount'> | null;
}): CodAmounts | null {
  const { payment } = order;
  if (payment?.method !== 'COD') return null;
  const original = Number(order.grandTotal);
  const remaining = Number(payment.amount);
  const cancelled = original - remaining;
  // amount thiếu (dữ liệu cũ) → NaN → không tách dòng.
  if (!(cancelled > 0)) return null;
  const unpaid = payment.status === 'PENDING' || payment.status === 'CANCELLED';
  return { original, cancelled, remaining, remainingLabel: unpaid ? 'Còn phải thu' : 'Thu khi nhận hàng' };
}
