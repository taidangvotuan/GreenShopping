// Public API của feature shop-product — nơi khác chỉ import từ đây
export { FavoriteButton } from './components/favorite-button';
export { CertificationList, GreenLabels } from './components/green-label';
export { ProductCard, ProductCardSkeleton } from './components/product-card';
export { ProductDetail } from './components/product-detail';
export { ActiveFilterChips, ProductFilter, ProductSortSelect } from './components/product-filter';
export { ProductCatalog, ProductCatalogFallback, ProductGrid } from './components/product-grid';
export { productKeys, useProductDetail, useProductList, useToggleFavorite } from './hooks/use-products';
export { productApi } from './services/product-api';
export * from './filter-params';
export type * from './types';
