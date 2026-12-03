import type { Metadata } from 'next';
import { AccountProfile } from '../../../../features/auth-user';

export const metadata: Metadata = { title: 'Tài khoản của tôi' };

export default function AccountProfilePage() {
  return <AccountProfile />;
}
