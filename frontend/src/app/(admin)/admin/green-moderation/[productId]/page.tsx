import { GreenModerationDossier } from '../../../../../features/shop-product/components/green-moderation-panel';

export default async function AdminGreenDossierPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  return <GreenModerationDossier productId={productId} />;
}
