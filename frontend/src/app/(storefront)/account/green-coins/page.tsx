import type { Metadata } from 'next';
import { GreenPointBalance } from '../../../../features/green-coins/components/green-point-balance';

export const metadata: Metadata = { title: 'Green Coins' };

export default function GreenCoinsPage() {
  return <GreenPointBalance />;
}
