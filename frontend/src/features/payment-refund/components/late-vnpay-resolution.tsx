'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Textarea } from '../../../shared/components/ui/textarea';
import { dateTime, money } from '../../cart-order/components/checkout-summary';
import { orderCode, paymentLabels } from '../../cart-order/components/order-status-timeline';
import type { LateVnpayResolution, ManagedPayment } from '../../cart-order/types';
import { lateVnpayResultLabels } from '../late-vnpay';
import { paymentApi } from '../services/payment-api';

/** GS-06: kết quả Admin đã ghi nhận cho ca VNPAY xác nhận muộn, thay cho cảnh báo "cần đối soát". */
export function LateVnpayResolutionNote({ payment }: { payment: ManagedPayment }) {
  if (!payment.lateResolution) return null;
  return (
    <div className="mt-1 space-y-0.5 text-xs text-gray-600">
      <p className="font-medium text-gray-800">
        Xác nhận muộn đã xử lý: {lateVnpayResultLabels[payment.lateResolution]}
      </p>
      <p>
        {payment.lateResolvedBy?.fullName ?? 'Quản trị viên'}
        {payment.lateResolvedAt && ` · ${dateTime(payment.lateResolvedAt)}`}
      </p>
      {payment.lateResolutionNote && <p className="break-words">{payment.lateResolutionNote}</p>}
    </div>
  );
}

/**
 * GS-06: Admin đối chiếu tại cổng VNPAY rồi ghi nhận cách đã xử lý. Đơn giữ trạng thái hết hạn / đã hủy,
 * không tự giao lại. Hộp thoại mở khi được gắn vào trang và đóng khi trang bỏ nó đi.
 */
export function LateVnpayResolutionDialog({
  payment,
  onClose,
}: {
  payment: ManagedPayment;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [result, setResult] = useState<LateVnpayResolution | null>(null);
  const [note, setNote] = useState('');
  const cache = useQueryClient();
  const resolve = useMutation({
    mutationFn: (input: { result: LateVnpayResolution; note: string }) =>
      paymentApi.resolveLateVnpay(payment.masterOrder.id, input),
    onSuccess: async () => {
      onClose();
      await cache.invalidateQueries({ queryKey: ['manage-payments'] });
    },
  });
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (result && note.trim()) resolve.mutate({ result, note: note.trim() });
  };
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-gray-200 bg-white p-5 text-gray-900 backdrop:bg-gray-950/40"
      onCancel={(event) => {
        event.preventDefault();
        if (!resolve.isPending) onClose();
      }}
    >
      <form onSubmit={submit} className="space-y-4">
        <h2 id={titleId} className="text-lg font-semibold">Xử lý xác nhận VNPAY đến muộn</h2>
        <p className="text-sm text-gray-700">
          VNPAY báo thanh toán thành công <strong>{money(payment.amount)}</strong> (mã GD{' '}
          {payment.vnpayTransactionNo}) cho đơn {orderCode(payment.masterOrder.id)} sau khi giao dịch đã chuyển
          sang &quot;{paymentLabels[payment.status]}&quot;. Đơn đã trả hàng về kho nên không giao lại. Đối chiếu tại
          cổng VNPAY rồi ghi nhận kết quả.
        </p>
        <fieldset className="space-y-2" disabled={resolve.isPending}>
          <legend className="text-sm font-semibold">Kết quả đối chiếu</legend>
          {(Object.keys(lateVnpayResultLabels) as LateVnpayResolution[]).map((value) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="late-vnpay-result"
                value={value}
                required
                checked={result === value}
                onChange={() => setResult(value)}
              />
              {lateVnpayResultLabels[value]}
            </label>
          ))}
        </fieldset>
        <Textarea
          label="Ghi chú"
          required
          rows={3}
          maxLength={255}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={resolve.isPending}
          hint="Ví dụ: mã hoàn tiền tại VNPAY, ngày đối chiếu."
        />
        <ErrorMessage error={resolve.error} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={resolve.isPending} onClick={onClose}>
            Quay lại
          </Button>
          <Button type="submit" disabled={!result || !note.trim()} isLoading={resolve.isPending}>
            Ghi nhận đã xử lý
          </Button>
        </div>
      </form>
    </dialog>
  );
}
