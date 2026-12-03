import { SellerProductCreate } from '../../../../../features/shop-product/components/seller-product-editor';

export default async function SellerProductCreatePage({
  searchParams,
}: {
  searchParams: Promise<{ shop?: string | string[] }>;
}) {
  const { shop } = await searchParams;
  return <SellerProductCreate shopId={typeof shop === 'string' ? shop : undefined} />;
}
