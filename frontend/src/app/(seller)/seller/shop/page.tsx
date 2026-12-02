import type { Metadata } from 'next';
import { RoleGuard } from '../../../../features/auth-user';
import { SellerShops } from '../../../../features/shop-product';

export const metadata: Metadata = { title: 'Hồ sơ shop' };

export default function SellerShopPage() {
  return (
    <RoleGuard allow={['SELLER']}>
      <SellerShops />
    </RoleGuard>
  );
}
