import type { Metadata } from 'next';
import { AddressBook } from '../../../../features/auth-user/components/address-form';

export const metadata: Metadata = { title: 'Sổ địa chỉ' };

export default function AccountAddressesPage() {
  return <AddressBook />;
}
