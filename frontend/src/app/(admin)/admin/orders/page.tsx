import type { Metadata } from 'next';
import { OrderLookup } from '../../../../features/cart-order/components/order-lookup';

export const metadata: Metadata = { title: 'Tra cứu đơn hàng' };

export default function AdminOrdersPage() {
  return <OrderLookup />;
}
