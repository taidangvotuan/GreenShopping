'use client';

import { useState } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { cn } from '../../../shared/utils/cn.util';
import { formatVnd } from '../../../shared/utils/currency.util';
import { formatCo2 } from '../../shipment-carbon/carbon-format';
import { useDashboardStats } from '../hooks/use-dashboard-stats';
import { GreenImpactChart } from './green-impact-chart';
import { StatCard } from './stat-card';

const RANGES = [7, 14, 30, 90] as const;
const count = new Intl.NumberFormat('vi-VN');
const decimal = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

/** Doanh thu rút gọn cho stat tile: 1,2 tỷ ₫ · 12,5 triệu ₫ · 950.000 ₫. */
function compactVnd(value: number) {
  if (value >= 1_000_000_000) return `${decimal.format(value / 1_000_000_000)} tỷ ₫`;
  if (value >= 1_000_000) return `${decimal.format(value / 1_000_000)} triệu ₫`;
  return formatVnd(value);
}

const day = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;

/** UC-14 — báo cáo tổng quan: đơn, doanh thu, CO2e, CO2e tiết kiệm, % giao xanh, Green Coins đã phát. */
export function ReportsDashboard() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(14);
  const report = useDashboardStats(days);
  const data = report.data;

  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-primary-900">Báo cáo &amp; tác động xanh</h1>
        <p className="mt-1 text-sm text-gray-600">
          Tính trên đơn con đã thanh toán/xác nhận và chưa hủy. CO2e là ước lượng theo công thức và hệ số công khai.
        </p>
      </header>
      {/* Một hàng bộ lọc phía trên, áp cho mọi số liệu bên dưới. */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Khoảng thời gian">
        {RANGES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={days === value}
            onClick={() => setDays(value)}
            className={cn(
              'rounded-lg border px-3 py-1.5 text-sm font-medium',
              days === value
                ? 'border-primary-800 bg-primary-100 text-primary-900'
                : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50',
            )}
          >
            {value} ngày qua
          </button>
        ))}
        {data && (
          <span className="text-sm text-gray-600">
            {day(data.period.from)} – {day(data.period.to)}
          </span>
        )}
      </div>
      <ErrorMessage error={report.error} />
      {report.isPending && <p role="status">Đang tải số liệu…</p>}
      {data && (
        <div className={cn('space-y-5 transition-opacity', report.isFetching && 'opacity-60')}>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label="Đơn hàng hợp lệ"
              value={count.format(data.orders)}
              hint={`${count.format(data.subOrders)} đơn con, ${count.format(data.deliveredSubOrders)} đã giao`}
            />
            <StatCard
              label="Doanh thu đã giao"
              value={compactVnd(data.deliveredRevenue)}
              hint={`Giá trị đơn hiệu lực ${compactVnd(data.gmv)}`}
            />
            <StatCard
              label="Tổng CO2e ước tính"
              value={formatCo2(data.co2e.totalGrams)}
              hint={`${count.format(data.co2e.coveredSubOrders)} đơn con có số liệu carbon`}
            />
            <StatCard
              label="CO2e tiết kiệm"
              value={formatCo2(data.co2e.savedGrams)}
              hint={`Giảm ${decimal.format(data.co2e.savedPercent)}% so với giao tiêu chuẩn + bao bì thường`}
            />
            <StatCard
              label="Đơn con giao xanh"
              value={`${decimal.format(data.greenShippingRate)}%`}
              hint={`Bao bì xanh ${decimal.format(data.ecoPackagingRate)}%`}
            />
            <StatCard
              label="Green Coins đã phát"
              value={count.format(data.points.issued)}
              hint={`Đã dùng ${count.format(data.points.spent)} · hoàn ${count.format(data.points.refunded)}`}
            />
          </div>
          <section className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="font-semibold text-gray-900">CO2e theo ngày</h2>
            <p className="mb-3 text-sm text-gray-600">Gram CO2e của các đơn đặt trong ngày (giờ Việt Nam).</p>
            <GreenImpactChart daily={data.daily} />
          </section>
        </div>
      )}
    </section>
  );
}
