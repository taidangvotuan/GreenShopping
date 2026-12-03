'use client';

import { useCurrentUser } from '../../../../features/auth-user';
import { GreenCriteriaManager } from '../../../../features/shop-product/components/green-criteria-manager';

/** STAFF xem bộ tiêu chí; chỉ ADMIN công bố phiên bản mới (backend: PUT /green-criteria @Roles('ADMIN')). */
export default function AdminGreenCriteriaPage() {
  const { user } = useCurrentUser();
  return <GreenCriteriaManager canEdit={!!user?.roles.includes('ADMIN')} />;
}
