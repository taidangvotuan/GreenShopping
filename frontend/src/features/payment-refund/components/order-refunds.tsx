'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { orderApi, ordersKey } from '../../cart-order/services/order-api';
import { RefundStatus } from './refund-status';

/** UC-19 phía khách: trạng thái hoàn tiền của các đơn con đã hủy sau khi thanh toán online. */
export function OrderRefunds({ orderId }: { orderId: string }) {
  const order = useQuery({ queryKey: [...ordersKey, orderId], queryFn: () => orderApi.get(orderId), retry: false });
  const refunds = order.data?.subOrders.filter((subOrder) => subOrder.refund) ?? [];
  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <Link href={`/orders/${orderId}`} className="text-sm font-semibold text-primary-900">
        ← Quay lại đơn hàng
      </Link>
      <h1 className="text-3xl font-bold">Hoàn tiền</h1>
      <ErrorMessage error={order.error} />
      {order.isPending && <p role="status">Đang tải…</p>}
      {order.data && refunds.length === 0 && (
        <EmptyState
          title="Đơn hàng chưa có yêu cầu hoàn tiền"
          description="Yêu cầu hoàn tiền được tạo tự động khi bạn hủy một đơn con đã thanh toán trực tuyến."
        />
      )}
      {refunds.map((subOrder) => (
        <article key={subOrder.id} className="space-y-2 rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="font-semibold">{subOrder.shopName}</h2>
          <p className="text-sm text-gray-700">Lý do hủy: {subOrder.refund!.reason}</p>
          <RefundStatus refund={subOrder.refund!} />
        </article>
      ))}
      <p className="text-xs text-gray-500">
        Môi trường demo: tiền hoàn được quản trị viên xác nhận thủ công, hệ thống không gọi cổng thanh toán thật.
      </p>
    </section>
  );
}
