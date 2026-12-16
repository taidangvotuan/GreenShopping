'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useState, type ReactNode } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Textarea } from '../../../shared/components/ui/textarea';
import { greenPointKey } from '../../green-coins/services/green-point-api';
import { promotionsKey } from '../../promotion/services/promotion-api';
import { quoteKey } from '../services/checkout-api';
import { orderApi, ordersKey } from '../services/order-api';

export function CancelMasterOrderAction({
  orderId,
  canCancel,
  paidOnline,
}: {
  orderId: string;
  canCancel: boolean;
  paidOnline: boolean;
}) {
  return (
    <OrderCancelAction
      label="Hủy toàn bộ đơn"
      subject="toàn bộ đơn hàng"
      canCancel={canCancel}
      paidOnline={paidOnline}
      request={(reason) => orderApi.cancelOrder(orderId, reason)}
    />
  );
}

export function CancelSubOrderAction({
  orderId,
  subOrderId,
  shopName,
  paidOnline,
}: {
  orderId: string;
  subOrderId: string;
  shopName: string;
  paidOnline: boolean;
}) {
  return (
    <OrderCancelAction
      label={`Hủy đơn của ${shopName}`}
      subject={<>đơn con của <strong>{shopName}</strong></>}
      paidOnline={paidOnline}
      request={(reason) => orderApi.cancelSubOrder(orderId, subOrderId, reason)}
    />
  );
}

function OrderCancelAction({
  label,
  subject,
  canCancel = true,
  paidOnline,
  request,
}: {
  label: string;
  subject: ReactNode;
  canCancel?: boolean;
  paidOnline: boolean;
  request: (reason: string) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const cache = useQueryClient();
  const trimmedReason = reason.trim();
  const cancel = useMutation({
    mutationFn: request,
    onError: (error) => {
      if (isAxiosError(error) && error.response?.status === 409) {
        return cache.invalidateQueries({ queryKey: ordersKey });
      }
    },
    onSuccess: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: ordersKey }),
        cache.invalidateQueries({ queryKey: quoteKey }),
        cache.invalidateQueries({ queryKey: promotionsKey }),
        cache.invalidateQueries({ queryKey: greenPointKey }),
        cache.invalidateQueries({ queryKey: ['products'] }),
      ]),
  });

  if (!canCancel || cancel.isSuccess) return <ErrorMessage error={cancel.error} />;
  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  }
  return (
    <form
      className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (trimmedReason && !cancel.isPending) cancel.mutate(trimmedReason);
      }}
    >
      <p className="text-sm text-red-900">
        Khi hủy {subject}, hàng được hoàn kho và Điểm xanh đã dùng được hoàn lại.
        {paidOnline
          ? ' Số tiền đã thanh toán sẽ được hoàn sau khi quản trị viên xác nhận.'
          : ' Bạn sẽ không phải thanh toán khoản COD của đơn này.'}
      </p>
      <Textarea
        label="Lý do hủy"
        required
        maxLength={500}
        disabled={cancel.isPending}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <ErrorMessage error={cancel.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="danger" size="sm" isLoading={cancel.isPending} disabled={!trimmedReason}>
          Xác nhận hủy
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            cancel.reset();
            setOpen(false);
          }}
          disabled={cancel.isPending}
        >
          Giữ đơn
        </Button>
      </div>
    </form>
  );
}
