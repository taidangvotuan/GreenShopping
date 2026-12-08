'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Pagination } from '../../../shared/components/ui/pagination';
import { cn } from '../../../shared/utils/cn.util';
import { greenPointApi, greenPointKey } from '../services/green-point-api';
import { transactionTypeLabels, type GreenPointTransactionType } from '../types';

const dateTime = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));

const FILTERS: (GreenPointTransactionType | undefined)[] = [undefined, 'EARN', 'SPEND', 'REFUND', 'REVOKE'];

/** UC-08: lịch sử Green Coins — mỗi lần số dư đổi có một dòng sổ cái, kèm đơn liên quan và số dư sau giao dịch. */
export function GreenPointHistory({ enabled }: { enabled: boolean }) {
  const [page, setPage] = useState(1);
  const [type, setType] = useState<GreenPointTransactionType | undefined>();
  const history = useQuery({
    queryKey: [...greenPointKey, 'history', page, type],
    queryFn: () => greenPointApi.history(page, type),
    enabled,
    placeholderData: keepPreviousData,
  });

  return (
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Lịch sử Green Coins</h2>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Lọc theo loại giao dịch">
          {FILTERS.map((value) => (
            <button
              key={value ?? 'ALL'}
              type="button"
              aria-pressed={type === value}
              onClick={() => {
                setType(value);
                setPage(1);
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium',
                type === value ? 'border-primary-800 bg-primary-100 text-primary-900' : 'border-gray-300 text-gray-700',
              )}
            >
              {value ? transactionTypeLabels[value] : 'Tất cả'}
            </button>
          ))}
        </div>
      </div>
      <ErrorMessage error={history.error} />
      {history.isPending && <p role="status" className="text-sm text-gray-600">Đang tải lịch sử…</p>}
      {history.data && history.data.items.length === 0 && (
        <EmptyState
          title="Chưa có giao dịch điểm"
          description="Điểm được cộng khi đơn hàng giao thành công; giao bằng xe máy điện và chọn bao bì xanh để nhận thêm."
        />
      )}
      {!!history.data?.items.length && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="text-xs uppercase text-gray-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Thời gian</th>
                <th className="py-2 pr-3 font-medium">Loại</th>
                <th className="py-2 pr-3 font-medium">Nội dung</th>
                <th className="py-2 pr-3 text-right font-medium">Điểm</th>
                <th className="py-2 text-right font-medium">Số dư</th>
              </tr>
            </thead>
            <tbody>
              {history.data.items.map((item) => (
                <tr key={item.id} className="border-t border-gray-100 align-top">
                  <td className="py-2 pr-3 whitespace-nowrap text-gray-600">{dateTime(item.createdAt)}</td>
                  <td className="py-2 pr-3">{transactionTypeLabels[item.type]}</td>
                  <td className="py-2 pr-3">
                    <span className="block">{item.note ?? '—'}</span>
                    {item.masterOrderId && (
                      <Link href={`/orders/${item.masterOrderId}`} className="text-xs text-primary-800 underline">
                        {item.subOrder ? `Đơn của ${item.subOrder.shopName}` : 'Xem đơn hàng'}
                      </Link>
                    )}
                  </td>
                  <td
                    className={cn(
                      'py-2 pr-3 text-right font-semibold tabular-nums',
                      item.points > 0 ? 'text-primary-800' : 'text-gray-900',
                    )}
                  >
                    {item.points > 0 ? '+' : ''}
                    {item.points.toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2 text-right tabular-nums">{BigInt(item.balanceAfter).toLocaleString('vi-VN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {history.data && (
        <Pagination page={page} total={history.data.total} pageSize={history.data.pageSize} onChange={setPage} />
      )}
    </section>
  );
}
