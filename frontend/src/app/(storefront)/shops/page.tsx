import type { Metadata } from 'next';
import { ShopDirectory } from '../../../features/shop-product/components/shop-directory';

export const metadata: Metadata = { title: 'Cửa hàng' };

export default function ShopsPage() {
  return <ShopDirectory />;
}
