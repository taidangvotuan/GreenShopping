'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCo2 } from '../../shipment-carbon/carbon-format';
import type { DailyPoint } from '../types';

/**
 * CO2e phát thải và CO2e tiết kiệm theo ngày (2 chuỗi cùng đơn vị gram → một trục, cột nhóm).
 * Màu: slot 1–2 bảng phân loại mặc định (#257de0, #f47230), đã chạy validate_palette.js (light): PASS;
 * cam < 3:1 so với nền → có chú giải, nhãn trực tiếp ở ngày cuối và bảng dữ liệu đi kèm.
 */
const SERIES = [
  { key: 'co2eGrams', name: 'CO2e phát thải', color: '#257de0' },
  { key: 'savedGrams', name: 'CO2e tiết kiệm', color: '#f47230' },
] as const;

const INK_SECONDARY = '#666666';
const GRID = '#e7e7e7';
const AXIS = '#c2c2c2';

const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Một kiểu nhãn cho cả trục: đủ số gram dưới 10.000, từ 10.000 trở lên đổi sang kg. */
function tickFormatter(max: number) {
  const inKg = max >= 10_000;
  const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: inKg ? 1 : 0 });
  return (value: number) => (inKg ? `${format.format(value / 1_000)} kg` : `${format.format(value)} g`);
}

function ChartTooltip({
  active,
  label,
  payload,
}: {
  active?: boolean;
  label?: string;
  payload?: { dataKey?: string | number; value?: number | string }[];
}) {
  if (!active || !payload?.length || !label) return null;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm shadow-sm">
      <p className="mb-1 text-xs text-gray-600">Ngày {shortDate(label)}</p>
      {SERIES.map((series) => {
        const entry = payload.find((item) => item.dataKey === series.key);
        return (
          <p key={series.key} className="flex items-center gap-2">
            <span className="inline-block h-0.5 w-3 rounded" style={{ backgroundColor: series.color }} aria-hidden />
            <strong className="font-semibold text-gray-900">{formatCo2(Number(entry?.value ?? 0))}</strong>
            <span className="text-gray-600">{series.name}</span>
          </p>
        );
      })}
    </div>
  );
}

export function GreenImpactChart({ daily }: { daily: DailyPoint[] }) {
  const max = Math.max(0, ...daily.flatMap((point) => [point.co2eGrams, point.savedGrams]));
  const lastIndex = daily.length - 1;
  const total = daily.reduce((sum, point) => sum + point.co2eGrams, 0);
  const saved = daily.reduce((sum, point) => sum + point.savedGrams, 0);

  return (
    <figure className="space-y-3">
      <ul className="flex flex-wrap gap-4 text-sm text-gray-700" aria-label="Chú giải">
        {SERIES.map((series) => (
          <li key={series.key} className="flex items-center gap-2">
            <span className="inline-block size-3 rounded-sm" style={{ backgroundColor: series.color }} aria-hidden />
            {series.name}
          </li>
        ))}
      </ul>
      <div
        role="img"
        aria-label={`Biểu đồ CO2e theo ngày: tổng phát thải ${formatCo2(total)}, tiết kiệm ${formatCo2(saved)}. Số liệu từng ngày ở bảng bên dưới.`}
        className="h-80 w-full"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={daily} margin={{ top: 24, right: 8, bottom: 8, left: 8 }} barGap={2} barCategoryGap="24%">
            <CartesianGrid vertical={false} stroke={GRID} strokeWidth={1} />
            <XAxis
              dataKey="date"
              tickFormatter={shortDate}
              tick={{ fill: INK_SECONDARY, fontSize: 12 }}
              axisLine={{ stroke: AXIS }}
              tickLine={false}
              interval="preserveStartEnd"
              minTickGap={12}
            />
            <YAxis
              tickFormatter={tickFormatter(max)}
              tick={{ fill: INK_SECONDARY, fontSize: 12 }}
              className="tabular-nums"
              axisLine={false}
              tickLine={false}
              width={64}
              allowDecimals={false}
            />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f3f4f6' }} />
            {SERIES.map((series) => (
              <Bar
                key={series.key}
                dataKey={series.key}
                name={series.name}
                fill={series.color}
                radius={[4, 4, 0, 0]}
                maxBarSize={12}
                isAnimationActive={false}
              >
                {/* Nhãn chọn lọc: chỉ ngày cuối cùng (giá trị trên đầu cột), còn lại xem tooltip/bảng. */}
                <LabelList
                  dataKey={series.key}
                  position="top"
                  content={(props) => {
                    const { x, y, width, value, index } = props as {
                      x?: number;
                      y?: number;
                      width?: number;
                      value?: number;
                      index?: number;
                    };
                    if (index !== lastIndex || !value || x === undefined || y === undefined) return null;
                    return (
                      <text
                        x={x + (width ?? 0) / 2}
                        y={y - 6}
                        textAnchor="middle"
                        fill="#191919"
                        fontSize={11}
                      >
                        {formatCo2(Number(value))}
                      </text>
                    );
                  }}
                />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-primary-900">Xem dạng bảng</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[28rem] text-left tabular-nums">
            <thead className="text-xs text-gray-600">
              <tr>
                <th className="py-1 pr-3 font-medium">Ngày</th>
                <th className="py-1 pr-3 text-right font-medium">Đơn</th>
                <th className="py-1 pr-3 text-right font-medium">Đơn con giao xanh</th>
                <th className="py-1 pr-3 text-right font-medium">CO2e phát thải</th>
                <th className="py-1 text-right font-medium">CO2e tiết kiệm</th>
              </tr>
            </thead>
            <tbody>
              {daily.map((point) => (
                <tr key={point.date} className="border-t border-gray-100">
                  <td className="py-1 pr-3">{shortDate(point.date)}</td>
                  <td className="py-1 pr-3 text-right">{point.orders}</td>
                  <td className="py-1 pr-3 text-right">
                    {point.greenSubOrders}/{point.subOrders}
                  </td>
                  <td className="py-1 pr-3 text-right">{formatCo2(point.co2eGrams)}</td>
                  <td className="py-1 text-right">{formatCo2(point.savedGrams)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
