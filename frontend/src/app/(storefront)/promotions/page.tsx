import type { Metadata } from 'next';
import { PromotionList } from '../../../features/promotion/components/promotion-list';

export const metadata: Metadata = { title: 'Ưu đãi' };

export default function PromotionsPage() {
  return <PromotionList />;
}
