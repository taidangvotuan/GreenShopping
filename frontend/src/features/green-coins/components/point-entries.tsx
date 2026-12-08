import { Coins } from 'lucide-react';
import type { PointEntry } from '../../cart-order/types';
import { transactionTypeLabels } from '../types';

/** Các bút toán Green Coins gắn với một đơn/đơn con (tích điểm, dùng điểm, hoàn, thu hồi). */
export function PointEntries({ entries }: { entries: PointEntry[] }) {
  if (!entries.length) return null;
  return (
    <ul className="space-y-1 text-sm">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-center gap-2">
          <Coins className="size-4 text-primary-800" aria-hidden />
          <span className={`font-semibold tabular-nums ${entry.points > 0 ? 'text-primary-800' : 'text-gray-800'}`}>
            {entry.points > 0 ? '+' : ''}
            {entry.points.toLocaleString('vi-VN')} Green Coins
          </span>
          <span className="text-gray-600">
            {transactionTypeLabels[entry.type]}
            {entry.note ? ` · ${entry.note}` : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}
