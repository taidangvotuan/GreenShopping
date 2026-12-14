import type { AvailablePromotion } from '../types';

function audienceLabel(promotion: AvailablePromotion) {
  switch (promotion.eligibility) {
    case 'NEW_CUSTOMER':
      return 'Khách chưa có đơn hàng còn hiệu lực';
    case 'REFERRER':
      return `Ít nhất ${promotion.minReferrals.toLocaleString('vi-VN')} người được mời đã nhận hàng`;
    case 'ALL':
      return 'Tất cả tài khoản';
  }
}

export function PromotionConditions({
  promotion,
  showEligibility = true,
  greenWarning,
}: {
  promotion: AvailablePromotion;
  showEligibility?: boolean;
  greenWarning?: string | null;
}) {
  const { perUserLimit, usedCount, eligible, eligibilityError, minGreenScore } = promotion;
  return (
    <div className="space-y-1 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-md bg-primary-50 px-2 py-1 font-medium text-primary-900">
          {audienceLabel(promotion)}
        </span>
        <span className="text-gray-600">
          {usedCount === undefined
            ? `${perUserLimit.toLocaleString('vi-VN')} lượt/tài khoản`
            : `Đã dùng ${usedCount.toLocaleString('vi-VN')}/${perUserLimit.toLocaleString('vi-VN')} lượt`}
        </span>
      </div>
      {minGreenScore != null && (
        <p className="font-medium text-gray-700">
          Cần ít nhất 1 sản phẩm có Green Score công khai từ {Number(minGreenScore).toLocaleString('vi-VN')}/100.
        </p>
      )}
      {showEligibility && eligible !== undefined && (!eligible || !greenWarning) && (
        <p className={eligible ? 'font-medium text-primary-900' : 'font-medium text-amber-900'}>
          {eligible ? 'Đạt điều kiện tài khoản' : eligibilityError || 'Tài khoản chưa đủ điều kiện'}
        </p>
      )}
      {showEligibility && greenWarning && (
        <p role="status" className="font-medium text-amber-900">{greenWarning}</p>
      )}
    </div>
  );
}
