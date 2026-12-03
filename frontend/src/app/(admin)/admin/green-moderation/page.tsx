import type { Metadata } from 'next';
import { GreenModerationPanel } from '../../../../features/shop-product';

export const metadata: Metadata = { title: 'Duyệt chứng nhận xanh' };

export default function GreenModerationPage() {
  return <GreenModerationPanel />;
}
