import type { Metadata } from 'next';
import { GreenCoinsAdmin } from '../../../../features/green-coins/components/green-coins-admin';

export const metadata: Metadata = { title: 'Green Coins' };

export default function AdminGreenCoinsPage() {
  return <GreenCoinsAdmin />;
}
