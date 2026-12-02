import type { Metadata } from 'next';
import { ShopApprovalPanel } from '../../../../features/shop-product';

export const metadata: Metadata = { title: 'Duyệt hồ sơ shop' };

export default function AdminShopsPage() {
  return <ShopApprovalPanel />;
}
