import type { Metadata } from 'next';
import { RoleGuard } from '../../../../features/auth-user';
import { SellerCertifications } from '../../../../features/shop-product';

export const metadata: Metadata = { title: 'Chứng nhận sản phẩm' };

export default function SellerCertificationsPage() {
  return (
    <RoleGuard allow={['SELLER']}>
      <SellerCertifications />
    </RoleGuard>
  );
}
