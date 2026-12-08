import { Coins, Leaf } from 'lucide-react';
import { cn } from '../../../shared/utils/cn.util';
import { distanceBandLabels, formatCo2, savedPercent } from '../carbon-format';
import type { CarbonEstimate, CarbonTotals } from '../types';

const weightFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

/**
 * CO2e ước tính của một đơn con: E = W/1000 · D · EF_mode + EF_pack. Luôn ghi rõ đây là ước lượng tham khảo
 * để so sánh các lựa chọn (Chương 2 — giới hạn của Carbon Footprint).
 */
export function CarbonFootprintCard({ carbon, className }: { carbon: CarbonEstimate; className?: string }) {
  const percent = savedPercent(carbon.savedGrams, carbon.baselineGrams);
  return (
    <div className={cn('space-y-2 rounded-lg border border-primary-100 bg-primary-50/60 p-3 text-sm', className)}>
      <p className="flex flex-wrap items-center gap-2 font-semibold text-primary-900">
        <Leaf className="size-4" aria-hidden />
        Dấu chân carbon ước tính: <span className="tabular-nums">{formatCo2(carbon.totalGrams)}</span>
      </p>
      <dl className="grid gap-x-4 gap-y-1 text-xs text-gray-700 sm:grid-cols-2">
        <div className="flex justify-between gap-2">
          <dt>Vận chuyển</dt>
          <dd className="tabular-nums">{formatCo2(carbon.shippingGrams)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Bao bì</dt>
          <dd className="tabular-nums">{formatCo2(carbon.packagingGrams)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Quãng đường</dt>
          <dd>
            ~{carbon.distanceKm.toLocaleString('vi-VN')} km ({distanceBandLabels[carbon.distanceBand]})
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Khối lượng</dt>
          <dd className="tabular-nums">
            {weightFormat.format(carbon.weightGrams / 1_000)} kg{carbon.weightEstimated ? ' (có món ước lượng)' : ''}
          </dd>
        </div>
      </dl>
      {carbon.savedGrams > 0 ? (
        <p className="rounded-md bg-white px-2 py-1 text-xs font-semibold text-primary-900">
          Tiết kiệm {formatCo2(carbon.savedGrams)} ({percent}%) so với giao tiêu chuẩn và bao bì thông thường
        </p>
      ) : (
        <p className="text-xs text-gray-600">
          Chọn giao bằng xe máy điện hoặc bao bì xanh để giảm phát thải của đơn này.
        </p>
      )}
    </div>
  );
}

/** Tổng tác động môi trường của cả đơn tổng và Green Coins dự kiến (checkout). */
export function CarbonSummaryCard({
  totals,
  estimatedPoints,
}: {
  totals: CarbonTotals;
  estimatedPoints?: number;
}) {
  const percent = savedPercent(totals.savedGrams, totals.baselineGrams);
  return (
    <section className="space-y-3 rounded-xl border border-primary-200 bg-white p-5 text-sm" aria-live="polite">
      <h2 className="flex items-center gap-2 font-semibold text-primary-900">
        <Leaf className="size-5" aria-hidden /> Tác động môi trường của đơn
      </h2>
      <p className="text-2xl font-bold tabular-nums text-primary-900">{formatCo2(totals.totalGrams)}</p>
      {totals.savedGrams > 0 ? (
        <p className="font-medium text-primary-800">
          Giảm {formatCo2(totals.savedGrams)} ({percent}%) so với giao tiêu chuẩn ({formatCo2(totals.baselineGrams)})
        </p>
      ) : (
        <p className="text-gray-600">Đơn đang dùng giao tiêu chuẩn và bao bì thông thường.</p>
      )}
      {estimatedPoints !== undefined && (
        <p className="flex items-center gap-2 rounded-lg bg-primary-50 px-3 py-2 font-medium text-primary-900">
          <Coins className="size-4" aria-hidden />
          Dự kiến nhận {estimatedPoints.toLocaleString('vi-VN')} Green Coins khi giao thành công
        </p>
      )}
      <p className="text-xs text-gray-500">
        Ước lượng tham khảo theo công thức và hệ số công khai{totals.factorVersion ? ` (bộ ${totals.factorVersion})` : ''}.
      </p>
    </section>
  );
}
