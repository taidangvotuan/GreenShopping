import { RoleGuard } from '../../../../features/auth-user';
import { OpenShopPanel } from '../../../../features/shop-product/components/seller-shop-panel';

export default function OpenShopPage() {
  return (
    <RoleGuard allow={['SELLER']}>
      <OpenShopPanel />
    </RoleGuard>
  );
}
