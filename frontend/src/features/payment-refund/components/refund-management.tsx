'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Pagination } from '../../../shared/components/ui/pagination';
import { cn } from '../../../shared/utils/cn.util';
import { formatVnd } from '../../../shared/utils/currency.util';
import type { ManagedRefund, RefundStatus } from '../../cart-order/types';
import { refundApi, refundsKey } from '../services/refund-api';

const dateTime = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(value),
  );

/**
 * UC-19 — Admin xử lý hoàn tiền cho đơn con đã trả online rồi bị hủy. Ranh giới demo/tiền thật: hệ thống KHÔNG gọi
 * API hoàn tiền của cổng thanh toán; Admin hoàn ngoài hệ thống rồi bấm xác nhận (có nhật ký kiểm toán).
 */
export function RefundManagement() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<RefundStatus | ''>('PENDING');
  const refunds = useQuery({
    queryKey: [...refundsKey, page, status],
    queryFn: () => refundApi.list(page, status),
    placeholderData: keepPreviousData,
  });

  return (
    <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Yêu cầu hoàn tiền</h2>
          <p className="text-sm text-gray-600">
            Chế độ demo: xác nhận sau khi đã hoàn thủ công, hệ thống không gọi API hoàn tiền của cổng thanh toán.
          </p>
        </div>
        <div className="flex gap-1" role="group" aria-label="Lọc trạng thái hoàn tiền">
          {(['PENDING', 'COMPLETED', ''] as const).map((value) => (
            <button
              key={value || 'ALL'}
              type="button"
              aria-pressed={status === value}
              onClick={() => {
                setStatus(value);
                setPage(1);
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium',
                status === value ? 'border-primary-800 bg-primary-100 text-primary-900' : 'border-gray-300 text-gray-700',
              )}
            >
              {value === 'PENDING' ? 'Chờ xử lý' : value === 'COMPLETED' ? 'Đã hoàn' : 'Tất cả'}
            </button>
          ))}
        </div>
      </div>
      <ErrorMessage error={refunds.error} />
      {refunds.isPending && <p role="status">Đang tải yêu cầu hoàn tiền…</p>}
      {refunds.data?.items.length === 0 && <p className="text-sm text-gray-600">Không có yêu cầu hoàn tiền.</p>}
      <ul className="space-y-3">
        {refunds.data?.items.map((refund) => <RefundRow key={refund.id} refund={refund} />)}
      </ul>
      {refunds.data && (
        <Pagination page={page} total={refunds.data.total} pageSize={refunds.data.pageSize} onChange={setPage} />
      )}
    </section>
  );
}

function RefundRow({ refund }: { refund: ManagedRefund }) {
  const [note, setNote] = useState('');
  const cache = useQueryClient();
  const complete = useMutation({
    mutationFn: () => refundApi.complete(refund.id, note.trim()),
    onSettled: () => cache.invalidateQueries({ queryKey: refundsKey }),
  });
  const done = refund.status === 'COMPLETED';
  return (
    <li className="space-y-2 rounded-lg border border-gray-200 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {formatVnd(refund.amount)} · {refund.subOrder.shopName} · {refund.payment.method}
        </p>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-xs font-semibold',
            done ? 'bg-primary-100 text-primary-900' : 'bg-amber-100 text-amber-900',
          )}
        >
          {done ? 'Đã hoàn' : 'Chờ xử lý'}
        </span>
      </div>
      <p className="text-gray-700">Lý do hủy: {refund.reason}</p>
      <p className="text-gray-600">
        Yêu cầu {dateTime(refund.createdAt)}
        {refund.requestedBy ? ` · ${refund.requestedBy.fullName} (${refund.requestedBy.email})` : ''} · Đơn #
        {refund.subOrder.masterOrderId.slice(0, 8).toUpperCase()}
        {refund.payment.vnpayTransactionNo ? ` · Mã GD VNPAY ${refund.payment.vnpayTransactionNo}` : ''}
      </p>
      {done ? (
        <p className="text-gray-600">
          Đã hoàn {refund.processedAt ? dateTime(refund.processedAt) : ''}
          {refund.processedBy ? ` bởi ${refund.processedBy.fullName}` : ''}
          {refund.processNote ? ` · ${refund.processNote}` : ''}
        </p>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            complete.mutate();
          }}
        >
          <label className="min-w-0 flex-1 text-sm">
            Ghi chú (mã giao dịch hoàn, nếu có)
            <input
              value={note}
              maxLength={255}
              onChange={(event) => setNote(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-gray-300 px-2 py-1.5"
            />
          </label>
          <Button type="submit" size="sm" isLoading={complete.isPending}>
            Xác nhận đã hoàn tiền
          </Button>
        </form>
      )}
      <ErrorMessage error={complete.error} />
    </li>
  );
}
