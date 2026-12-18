'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Pagination } from '../../../shared/components/ui/pagination';
import { dateTime, money } from '../../cart-order/components/checkout-summary';
import {
  orderCode,
  paymentDisplayStatus,
  paymentLabels,
  paymentMethodLabels,
  paymentStatusLabel,
  paymentTone,
  StatusBadge,
} from '../../cart-order/components/order-status-timeline';
import { ordersKey } from '../../cart-order/services/order-api';
import type { ManagedPayment, PaymentStatus } from '../../cart-order/types';
import { lateVnpayCase } from '../late-vnpay';
import { paymentApi } from '../services/payment-api';
import { LateVnpayResolutionDialog, LateVnpayResolutionNote } from './late-vnpay-resolution';

export function PaymentManagement() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<PaymentStatus | ''>('');
  const [selected, setSelected] = useState<ManagedPayment | null>(null);
  const [lateCase, setLateCase] = useState<ManagedPayment | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogTitle = useId();
  const cache = useQueryClient();
  const reconcile = useMutation({
    mutationFn: paymentApi.reconcileCod,
    onSuccess: async () => {
      setSelected(null);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['manage-payments'] }),
        cache.invalidateQueries({ queryKey: ['manage-shipments'] }),
        cache.invalidateQueries({ queryKey: ordersKey }),
      ]);
    },
  });
  const query = useQuery({
    queryKey: ['manage-payments', page, status],
    queryFn: () => paymentApi.manage(page, status),
    refetchInterval: 30_000,
  });
  useEffect(() => {
    const element = dialog.current;
    if (selected && element && !element.open) element.showModal();
    if (!selected && element?.open) element.close();
  }, [selected]);
  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Quản lý thanh toán</h1>
        <p className="max-w-3xl text-sm text-gray-700">
          Với COD, đơn vị vận chuyển thu tiền khi giao hàng. Sau khi giao đủ, quản trị viên GreenShopping
          đối chiếu khoản thu hộ đã chuyển về nền tảng rồi xác nhận tại đây.
        </p>
      </header>
      <label className="flex flex-wrap items-center gap-3 text-sm font-medium">
        Trạng thái
        <select
          className="rounded-lg border border-gray-300 bg-white p-2"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as PaymentStatus | '');
            setPage(1);
          }}
        >
          <option value="">Tất cả giao dịch</option>
          {Object.entries(paymentLabels).map(([key, value]) => (
            <option key={key} value={key}>
              {value}
            </option>
          ))}
        </select>
      </label>
      {query.isPending && <p role="status">Đang tải giao dịch…</p>}
      <ErrorMessage error={query.error} />
      {query.data?.items.length === 0 && <p>Chưa có giao dịch phù hợp.</p>}
      {!!query.data?.items.length && (
        <div className="overflow-x-auto xl:rounded-xl xl:border xl:border-gray-200 xl:bg-white">
          <table className="block w-full text-left text-sm xl:table xl:min-w-[60rem]">
            <thead className="sr-only bg-gray-100 text-gray-700 xl:not-sr-only">
              <tr>
                {['Đơn hàng', 'Phương thức', 'Số tiền', 'Trạng thái', 'Lịch sử', 'Thao tác'].map((title) => (
                  <th key={title} className="p-3" scope="col">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="grid gap-3 xl:table-row-group">
              {query.data.items.map((payment) => (
                <tr
                  key={payment.id}
                  className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 align-top sm:grid-cols-2 xl:table-row xl:border-x-0 xl:border-b-0"
                >
                  <td className="xl:p-3">
                    <strong className="whitespace-nowrap text-primary-900">{orderCode(payment.masterOrder.id)}</strong>
                    <p className="wrap-anywhere">{payment.masterOrder.recipientName}</p>
                    <p className="text-xs text-gray-600">{dateTime(payment.createdAt)}</p>
                  </td>
                  <td className="wrap-anywhere xl:p-3">
                    <p className="text-gray-600 xl:hidden">Phương thức</p>
                    {paymentMethodLabels[payment.method]}
                    {payment.vnpayTransactionNo && (
                      <p className="text-xs text-gray-600">Mã VNPAY {payment.vnpayTransactionNo}</p>
                    )}
                    {lateVnpayCase(payment) === 'open' && (
                      <p className="text-xs font-medium text-amber-800">Xác nhận đến muộn, cần đối soát</p>
                    )}
                    {lateVnpayCase(payment) === 'resolved' && <LateVnpayResolutionNote payment={payment} />}
                    {payment.hasStagingShipment && <p className="text-xs text-gray-600">Ahamove Staging</p>}
                  </td>
                  <td className="xl:p-3">
                    <p className="text-gray-600 xl:hidden">Số tiền</p>
                    <strong className="whitespace-nowrap tabular-nums">{money(payment.amount)}</strong>
                  </td>
                  <td className="xl:p-3">
                    <StatusBadge
                      label={payment.method === 'COD' && payment.hasStagingShipment
                        ? 'COD thử nghiệm'
                        : paymentStatusLabel(payment, payment.amount)}
                      tone={payment.method === 'COD' && payment.hasStagingShipment
                        ? 'neutral'
                        : paymentTone[paymentDisplayStatus(payment, payment.amount)]}
                    />
                    {payment.codReconciledAt && (
                      <p className="mt-1 text-xs text-gray-600">Quản trị xác nhận · {dateTime(payment.codReconciledAt)}</p>
                    )}
                  </td>
                  <td className="xl:p-3">
                    <details>
                      <summary className="cursor-pointer text-primary-900">Xem các mốc</summary>
                      <ul className="mt-2 space-y-2 text-xs">
                        {payment.events.map((event) => (
                          <li key={event.id}>
                            {paymentLabels[event.status]} · {dateTime(event.createdAt)}
                          </li>
                        ))}
                      </ul>
                      {payment.expiresAt && (
                        <p className="mt-2 text-xs">Hạn thanh toán {dateTime(payment.expiresAt)}</p>
                      )}
                    </details>
                  </td>
                  <td className="max-xl:empty:hidden xl:p-3">
                    {payment.method === 'COD' &&
                      !payment.hasStagingShipment &&
                      payment.masterOrder.status === 'COMPLETED' &&
                      paymentDisplayStatus(payment, payment.amount) === 'PENDING_MANUAL_RECONCILIATION' &&
                      Number(payment.amount) > 0 &&
                      !payment.codReconciledAt && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            reconcile.reset();
                            setSelected(payment);
                          }}
                        >
                          Đối soát COD
                        </Button>
                      )}
                    {payment.method === 'COD' && payment.hasStagingShipment && (
                      <p className="text-xs text-gray-600">Vận đơn thử nghiệm, không có khoản tiền thu hộ để đối soát.</p>
                    )}
                    {lateVnpayCase(payment) === 'open' && (
                      <Button size="sm" variant="outline" onClick={() => setLateCase(payment)}>
                        Ghi nhận đã xử lý
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {query.data && (
        <Pagination
          page={page}
          total={query.data.total}
          pageSize={query.data.pageSize}
          onChange={setPage}
        />
      )}
      <dialog
        ref={dialog}
        aria-labelledby={dialogTitle}
        className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-gray-200 bg-white p-5 text-gray-900 backdrop:bg-gray-950/40"
        onCancel={(event) => {
          event.preventDefault();
          if (!reconcile.isPending) setSelected(null);
        }}
      >
        {selected && (
          <div className="space-y-4">
            <h2 id={dialogTitle} className="text-lg font-semibold">Xác nhận đối soát COD</h2>
            <p className="text-sm text-gray-700">
              Đơn {orderCode(selected.masterOrder.id)} đã giao đủ. Đối chiếu sao kê hoặc báo cáo
              thu hộ của đơn vị vận chuyển. Chỉ xác nhận sau khi nền tảng đã nhận đủ{' '}
              <strong>{money(selected.amount)}</strong>.
            </p>
            <ErrorMessage error={reconcile.error} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" disabled={reconcile.isPending} onClick={() => setSelected(null)}>
                Quay lại
              </Button>
              <Button isLoading={reconcile.isPending} onClick={() => reconcile.mutate(selected.masterOrder.id)}>
                Xác nhận đã nhận tiền
              </Button>
            </div>
          </div>
        )}
      </dialog>
      {lateCase && (
        <LateVnpayResolutionDialog key={lateCase.id} payment={lateCase} onClose={() => setLateCase(null)} />
      )}
    </section>
  );
}
