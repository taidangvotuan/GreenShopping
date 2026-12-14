import type { Metadata } from 'next';
import { MasterOrderDetail } from '../../../../../features/cart-order/components/master-order-detail';

export const metadata: Metadata = { title: 'Chi tiết đơn hàng' };

export default async function AdminOrderPage({
  params,
}: {
  params: Promise<{ masterOrderId: string }>;
}) {
  const { masterOrderId } = await params;
  return <MasterOrderDetail id={masterOrderId} view="operations" />;
}
