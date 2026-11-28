import type { Metadata } from 'next';
import { Suspense } from 'react';
import {
  ProductCatalog,
  ProductCatalogFallback,
} from '../../../features/shop-product/components/product-grid';

export const metadata: Metadata = { title: 'Khám phá sản phẩm' };

/**
 * Bộ lọc đọc từ URL bằng useSearchParams trong ProductCatalog (client) → cần ranh giới Suspense
 * để trang vẫn được dựng tĩnh khi build (Next.js: "Missing Suspense boundary with useSearchParams").
 */
export default function ProductsPage() {
  return (
    <Suspense fallback={<ProductCatalogFallback />}>
      <ProductCatalog />
    </Suspense>
  );
}
