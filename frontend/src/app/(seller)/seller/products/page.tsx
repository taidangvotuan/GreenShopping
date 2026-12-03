import { SellerProductList } from '../../../../features/shop-product/components/seller-product-list';

export default async function SellerProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ shop?: string | string[] }>;
}) {
  const { shop } = await searchParams;
  return <SellerProductList initialShopId={typeof shop === 'string' ? shop : undefined} />;
}
