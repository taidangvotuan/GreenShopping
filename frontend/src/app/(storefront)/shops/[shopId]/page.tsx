import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicShop } from '../../../../features/shop-product';

export const metadata: Metadata = { title: 'Cửa hàng' };

export default async function ShopPage({ params }: { params: Promise<{ shopId: string }> }) {
  const { shopId } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(shopId)) notFound();
  return <PublicShop id={shopId} />;
}
