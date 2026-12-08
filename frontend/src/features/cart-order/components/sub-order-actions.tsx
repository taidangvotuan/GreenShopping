'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Textarea } from '../../../shared/components/ui/textarea';
import { orderApi, ordersKey } from '../services/order-api';

/**
 * UC-07: khách hủy một đơn con khi người bán chưa xác nhận sẵn sàng giao. Hệ thống hoàn kho, hoàn điểm đã dùng;
 * đơn đã trả online sinh yêu cầu hoàn tiền chờ Admin xác nhận; COD chỉ giảm số tiền phải thu.
 */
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
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const cache = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => orderApi.cancelSubOrder(orderId, subOrderId, reason.trim()),
    onSuccess: async () => {
      setOpen(false);
      setReason('');
      await Promise.all([
        cache.invalidateQueries({ queryKey: ordersKey }),
        cache.invalidateQueries({ queryKey: ['green-coins'] }),
        cache.invalidateQueries({ queryKey: ['products'] }),
      ]);
    },
  });

  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Hủy đơn của {shopName}
      </Button>
    );
  }
  return (
    <form
      className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim()) cancel.mutate();
      }}
    >
      <p className="text-sm text-red-900">
        Hủy đơn con của <strong>{shopName}</strong>: hàng được hoàn kho, Điểm xanh đã dùng được hoàn lại.
        {paidOnline
          ? ' Số tiền đã thanh toán sẽ được hoàn sau khi quản trị viên xác nhận.'
          : ' Bạn sẽ không phải thanh toán khoản COD của đơn này.'}
      </p>
      <Textarea
        label="Lý do hủy"
        required
        maxLength={500}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <ErrorMessage error={cancel.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="danger" size="sm" isLoading={cancel.isPending} disabled={!reason.trim()}>
          Xác nhận hủy
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={cancel.isPending}>
          Giữ đơn
        </Button>
      </div>
    </form>
  );
}
