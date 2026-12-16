import type { LateVnpayResolution, ManagedPayment } from '../cart-order/types';

export const lateVnpayResultLabels: Record<LateVnpayResolution, string> = {
  REFUNDED: 'Đã hoàn tiền cho khách tại VNPAY',
  NOT_CHARGED: 'Khách không bị trừ tiền',
};

/**
 * GS-06: VNPAY báo thành công sau khi đơn đã hết hạn / bị hủy (có mã giao dịch nhưng payment không thành công).
 * 'open': cần Admin xử lý; 'resolved': đã ghi nhận kết quả; 'none': mọi giao dịch khác.
 */
export function lateVnpayCase(
  payment: Pick<ManagedPayment, 'method' | 'status' | 'vnpayTransactionNo' | 'lateResolution'>,
): 'none' | 'open' | 'resolved' {
  if (payment.method !== 'VNPAY' || !payment.vnpayTransactionNo || payment.status === 'SUCCEEDED') {
    return 'none';
  }
  return payment.lateResolution ? 'resolved' : 'open';
}
