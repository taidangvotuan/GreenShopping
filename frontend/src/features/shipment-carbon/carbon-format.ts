import type { DistanceBand } from './types';

const grams = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const kilograms = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

/** 850 → "850 g CO2e"; 12.400 → "12,4 kg CO2e". */
export function formatCo2(value: number): string {
  return Math.abs(value) >= 1_000
    ? `${kilograms.format(value / 1_000)} kg CO2e`
    : `${grams.format(value)} g CO2e`;
}

export const distanceBandLabels: Record<DistanceBand, string> = {
  SAME_PROVINCE: 'cùng tỉnh/thành',
  SAME_REGION: 'cùng vùng',
  OTHER_REGION: 'khác vùng',
};

/** Phần trăm giảm so với mốc (0 khi mốc bằng 0). */
export function savedPercent(saved: number, baseline: number): number {
  return baseline > 0 ? Math.round((saved * 100) / baseline) : 0;
}
