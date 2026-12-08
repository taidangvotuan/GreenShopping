import { redirect } from 'next/navigation';

// Đơn con của shop được xử lý tập trung ở màn Tiến độ giao hàng.
export default function SellerSubOrderPage() {
  redirect('/seller/shipments');
}
