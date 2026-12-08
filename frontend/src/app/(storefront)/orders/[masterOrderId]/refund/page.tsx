import type { Metadata } from 'next';
import { OrderRefunds } from '../../../../../features/payment-refund/components/order-refunds';

export const metadata: Metadata = { title: 'Hoàn tiền đơn hàng' };

export default async function OrderRefundPage({ params }: { params: Promise<{ masterOrderId: string }> }) {
  const { masterOrderId } = await params;
  return <OrderRefunds orderId={masterOrderId} />;
}
