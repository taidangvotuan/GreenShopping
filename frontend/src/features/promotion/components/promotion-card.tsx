import { TicketPercent } from 'lucide-react';
import Link from 'next/link';
import { formatVnd } from '../../../shared/utils/currency.util';
import type { AvailablePromotion } from '../types';
import { PromotionConditions } from './promotion-conditions';

const date = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short' }).format(new Date(value));

export function PromotionCard({ promotion }: { promotion: AvailablePromotion }) {
  const discount =
    promotion.type === 'FIXED'
      ? `Giảm ${formatVnd(promotion.value)}`
      : `Giảm ${Number(promotion.value)}%${promotion.maxDiscount ? `, tối đa ${formatVnd(promotion.maxDiscount)}` : ''}`;
  return (
    <article className="flex gap-4 rounded-xl border border-gray-200 bg-white p-5">
      <TicketPercent className="size-8 shrink-0 text-primary-800" aria-hidden />
      <div className="min-w-0 space-y-2 break-words text-sm">
        <p className="text-lg font-bold tracking-wide text-primary-900">{promotion.code}</p>
        <p className="font-medium">{promotion.name}</p>
        <p className="text-gray-700">
          {discount} · đơn từ {formatVnd(promotion.minSubtotal)} tiền hàng
        </p>
        <PromotionConditions promotion={promotion} />
        {promotion.eligibility === 'REFERRER' && promotion.eligible !== undefined && (
          <Link href="/account/referrals" className="inline-block font-semibold text-primary-900 underline">
            Mời bạn bè và xem trạng thái
          </Link>
        )}
        <p className="text-xs text-gray-600">
          Hiệu lực {date(promotion.startsAt)} – {date(promotion.endsAt)} · tối đa 1 mã mỗi đơn
        </p>
      </div>
    </article>
  );
}
