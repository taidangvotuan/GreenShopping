import { SellerProductEditor } from '../../../../../features/shop-product/components/seller-product-editor';

export default async function SellerProductPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  return <SellerProductEditor productId={productId} />;
}
