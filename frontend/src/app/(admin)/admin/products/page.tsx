'use client';

import { useCurrentUser } from '../../../../features/auth-user';
import { ProductViolationPanel } from '../../../../features/shop-product/components/product-violation-panel';

/** STAFF tạm gỡ; chỉ ADMIN khôi phục (backend: POST .../restore @Roles('ADMIN')). */
export default function AdminProductsPage() {
  const { user } = useCurrentUser();
  return <ProductViolationPanel isAdmin={!!user?.roles.includes('ADMIN')} />;
}
