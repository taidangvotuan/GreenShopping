'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Pagination } from '../../../shared/components/ui/pagination';
import { managedOrderApi, managedOrdersKey } from '../services/order-api';
import type { ManagedOrder, ManagedOrderParams } from '../types';
import { dateTime, OrderAmount, panel } from './checkout-summary';
import {
  orderCode,
  orderLabels,
  orderTone,
  paymentDisplayStatus,
  paymentLabels,
  paymentMethodLabels,
  paymentStatusLabel,
  paymentTone,
  StatusBadge,
} from './order-status-timeline';

const initial: ManagedOrderParams = {
  search: '',
  shop: '',
  status: '',
  paymentStatus: '',
  from: '',
  to: '',
  page: 1,
};
const filtersKey = [...managedOrdersKey, 'filters'] as const;
const selectStyle =
  'mt-1.5 block h-11 w-full rounded-lg border border-gray-300 bg-white px-3 font-normal focus:border-primary-900 focus:outline-none focus:ring-2 focus:ring-primary-100';

/** UC-21 — tra cứu đơn tổng của tất cả người mua theo ngày đặt tại Việt Nam. */
export function OrderLookup() {
  const cache = useQueryClient();
  // Giữ bộ lọc khi quay lại từ trang chi tiết, không đưa số điện thoại vào URL của trang.
  const [params, setParams] = useState(() => cache.getQueryData<ManagedOrderParams>(filtersKey) ?? initial);
  const [draft, setDraft] = useState(params);
  const invalidRange = !!draft.to && draft.from > draft.to;
  const orders = useQuery({
    queryKey: [...managedOrdersKey, 'list', params],
    queryFn: () => managedOrderApi.list(params),
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 30_000,
  });

  function apply(next: ManagedOrderParams) {
    cache.setQueryData(filtersKey, next);
    setParams(next);
    setDraft(next);
  }

  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Tra cứu đơn hàng</h1>
        <p className="text-sm text-gray-600">
          Đơn tổng toàn sàn, mới nhất trước. Khoảng ngày tính theo ngày đặt hàng tại Việt Nam.
        </p>
      </header>
      <form
        className={`${panel} space-y-4`}
        onSubmit={(event) => {
          event.preventDefault();
          if (invalidRange) return;
          if (draft === params && params.page === 1) {
            void orders.refetch();
            return;
          }
          apply({ ...draft, search: draft.search.trim(), shop: draft.shop.trim(), page: 1 });
        }}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="xl:col-span-2">
            <Input
              type="search"
              label="Mã đơn hoặc số điện thoại nhận hàng"
              placeholder="GS-1234ABCD, mã đầy đủ hoặc số điện thoại"
              autoComplete="off"
              maxLength={64}
              value={draft.search}
              onChange={(event) => setDraft({ ...draft, search: event.target.value })}
            />
          </div>
          <div className="xl:col-span-2">
            <Input
              type="search"
              label="Tên shop"
              placeholder="Nhập một phần tên shop"
              maxLength={150}
              value={draft.shop}
              onChange={(event) => setDraft({ ...draft, shop: event.target.value })}
            />
          </div>
          <label className="text-sm font-semibold">
            Trạng thái đơn
            <select
              className={selectStyle}
              value={draft.status}
              onChange={(event) =>
                setDraft({ ...draft, status: event.target.value as ManagedOrderParams['status'] })
              }
            >
              <option value="">Tất cả trạng thái</option>
              {Object.entries(orderLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            Trạng thái thanh toán
            <select
              className={selectStyle}
              value={draft.paymentStatus}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  paymentStatus: event.target.value as ManagedOrderParams['paymentStatus'],
                })
              }
            >
              <option value="">Tất cả trạng thái</option>
              {Object.entries(paymentLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <Input
            label="Từ ngày"
            type="date"
            value={draft.from}
            onChange={(event) => setDraft({ ...draft, from: event.target.value })}
          />
          <Input
            label="Đến ngày"
            type="date"
            value={draft.to}
            error={invalidRange ? 'Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.' : undefined}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })}
          />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => apply(initial)}>
            Xóa bộ lọc
          </Button>
          <Button type="submit" disabled={invalidRange} isLoading={orders.isPending}>
            <Search className="size-4" aria-hidden /> Tra cứu
          </Button>
        </div>
      </form>

      {orders.isPending && <p role="status">Đang tải đơn hàng…</p>}
      {orders.isError && (
        <div className="space-y-3">
          <ErrorMessage error={orders.error} />
          <Button variant="outline" onClick={() => void orders.refetch()}>
            Thử lại
          </Button>
        </div>
      )}
      {orders.isSuccess && (
        <>
          {orders.data.items.length ? (
            <div className="space-y-3">
              <p role="status" className="text-sm font-semibold text-gray-700">
                {orders.data.meta.total.toLocaleString('vi-VN')} đơn tổng · Trang {orders.data.meta.page}/
                {orders.data.meta.totalPages}
              </p>
              <div className="overflow-x-auto xl:rounded-xl xl:border xl:border-gray-200 xl:bg-white">
                <table className="block w-full text-left text-sm xl:table xl:min-w-[58rem]">
                  <thead className="sr-only bg-gray-100 xl:not-sr-only">
                    <tr>
                      {[
                        'Đơn hàng',
                        'Người nhận',
                        'Tổng tiền',
                        'Trạng thái đơn',
                        'Thanh toán',
                        'Chi tiết',
                      ].map((title) => (
                        <th key={title} scope="col" className="p-3">
                          {title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="grid gap-3 xl:table-row-group">
                    {orders.data.items.map((order) => (
                      <OrderRow key={order.id} order={order} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <EmptyState
              title="Không tìm thấy đơn hàng"
              description="Kiểm tra mã đơn, số điện thoại hoặc thay đổi bộ lọc."
            />
          )}
          <Pagination
            page={orders.data.meta.page}
            total={orders.data.meta.total}
            pageSize={orders.data.meta.limit}
            onChange={(page) => apply({ ...params, page })}
          />
        </>
      )}
    </section>
  );
}

function OrderRow({ order }: { order: ManagedOrder }) {
  const { payment } = order;
  const code = orderCode(order.id);
  return (
    <tr className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 align-top min-[400px]:grid-cols-2 xl:table-row xl:border-x-0 xl:border-b-0 xl:hover:bg-gray-50">
      <td className="xl:p-3">
        <strong className="whitespace-nowrap text-primary-900">{code}</strong>
        <p className="mt-1 text-xs text-gray-600">{dateTime(order.createdAt)}</p>
        <p className="text-xs text-gray-600">{order.subOrderCount} đơn con</p>
      </td>
      <td className="break-words xl:max-w-52 xl:p-3">
        <p className="text-xs text-gray-600 xl:hidden">Người nhận</p>
        <p className="font-medium">{order.recipientName}</p>
        <p className="text-gray-600">{order.phone}</p>
      </td>
      <td className="font-semibold tabular-nums xl:p-3">
        <p className="text-xs font-normal text-gray-600 xl:hidden">Tổng tiền</p>
        <OrderAmount order={order} />
      </td>
      <td className="xl:p-3">
        <p className="mb-1 text-xs text-gray-600 xl:hidden">Trạng thái đơn</p>
        <StatusBadge label={orderLabels[order.status]} tone={orderTone[order.status]} />
        {order.hasStagingShipment && <p className="mt-1 text-xs text-gray-600">Giao thử nghiệm</p>}
      </td>
      <td className="space-y-1 xl:p-3">
        <p className="text-xs text-gray-600 xl:hidden">Thanh toán</p>
        {payment ? (
          <>
            <StatusBadge
              label={paymentStatusLabel(payment, order.grandTotal)}
              tone={paymentTone[paymentDisplayStatus(payment, order.grandTotal)]}
            />
            <p className="text-xs text-gray-600">
              {payment.method === 'COD' && order.hasStagingShipment
                ? 'COD thử nghiệm'
                : paymentMethodLabels[payment.method]}
            </p>
          </>
        ) : (
          <span className="text-gray-600">Chưa có dữ liệu</span>
        )}
      </td>
      <td className="self-center xl:p-3">
        <Link
          href={`/admin/orders/${order.id}`}
          className="font-semibold text-primary-900 underline underline-offset-2 hover:text-primary-700"
        >
          Xem chi tiết<span className="sr-only"> {code}</span>
        </Link>
      </td>
    </tr>
  );
}
