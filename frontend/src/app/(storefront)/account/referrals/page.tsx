import type { Metadata } from 'next';
import { RoleGuard } from '../../../../features/auth-user';
import { ReferralPanel } from '../../../../features/auth-user/components/referral-panel';

export const metadata: Metadata = { title: 'Mời bạn bè' };

export default function ReferralsPage() {
  return (
    <RoleGuard>
      <ReferralPanel />
    </RoleGuard>
  );
}
