import type { Metadata } from 'next';
import { UserTable } from '../../../../features/auth-user/components/user-table';

export const metadata: Metadata = { title: 'Tài khoản người dùng' };

export default function AdminUsersPage() {
  return <UserTable />;
}
