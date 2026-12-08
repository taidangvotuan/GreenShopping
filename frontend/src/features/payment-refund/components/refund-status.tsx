import { formatVnd } from '../../../shared/utils/currency.util';
import type { RefundSummary } from '../../cart-order/types';

const dateTime = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));

/** UC-19: trạng thái hoàn tiền của đơn con đã trả online rồi bị hủy (chế độ demo — Admin xác nhận thủ công). */
export function RefundStatus({ refund }: { refund: RefundSummary }) {
  const done = refund.status === 'COMPLETED';
  return (
    <p
      className={`rounded-lg px-3 py-2 text-sm ${done ? 'bg-primary-50 text-primary-900' : 'bg-amber-50 text-amber-900'}`}
    >
      Hoàn tiền {formatVnd(refund.amount)}:{' '}
      <strong>{done ? 'Đã hoàn' : 'Đang chờ xử lý'}</strong>
      {done && refund.processedAt ? ` (${dateTime(refund.processedAt)})` : ` · yêu cầu lúc ${dateTime(refund.createdAt)}`}
    </p>
  );
}
