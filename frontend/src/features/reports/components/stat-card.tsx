import type { ReactNode } from 'react';

/** Stat tile: nhãn (chữ thường đầu câu, không dấu hai chấm) · giá trị (chữ số tỷ lệ, không tabular) · ghi chú. */
export function StatCard({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="text-sm text-gray-600">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-gray-600">{hint}</p>}
    </div>
  );
}
