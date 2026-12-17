'use client';

import { RotateCcw, SearchX } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useId, useMemo, useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Pagination } from '../../../shared/components/ui/pagination';
import { cn } from '../../../shared/utils/cn.util';
import {
  activeFilterCount,
  catalogQueryString,
  DEFAULT_FILTERS,
  PAGE_SIZE,
  parseCatalogFilters,
  toFilterParams,
  type CatalogFilters,
} from '../filter-params';
import { useProductList } from '../hooks/use-products';
import type { Product } from '../types';
import { ProductCard, ProductCardSkeleton } from './product-card';
import { ActiveFilterChips, ProductFilter, ProductToolbar } from './product-filter';

// Dùng chung cho danh mục có cột lọc và trang cửa hàng toàn chiều rộng.
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-4';

export function ProductGrid({ products }: { products: Product[] }) {
  return (
    <ul className={GRID}>
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard product={product} />
        </li>
      ))}
    </ul>
  );
}

export function ProductGridSkeleton({ count = PAGE_SIZE }: { count?: number }) {
  return (
    <ul className={GRID} aria-hidden>
      {Array.from({ length: count }, (_, index) => (
        <li key={index}>
          <ProductCardSkeleton />
        </li>
      ))}
    </ul>
  );
}

/** Khung chờ của trang khi useSearchParams chưa sẵn sàng (ranh giới Suspense ở page.tsx). */
export function ProductCatalogFallback() {
  return (
    <section className="space-y-5" aria-busy="true" aria-label="Đang tải danh sách sản phẩm">
      <div className="h-4 w-40 animate-pulse rounded bg-gray-200" />
      <div className="h-9 w-72 animate-pulse rounded bg-gray-200" />
      <div className="lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-6">
        <div className="hidden space-y-3 lg:block">
          {[0, 1, 2, 3, 4, 5].map((key) => (
            <div key={key} className="h-5 animate-pulse rounded bg-gray-200" />
          ))}
        </div>
        <ProductGridSkeleton />
      </div>
    </section>
  );
}

/**
 * Trang "Khám phá sản phẩm": bộ lọc + sắp xếp + phân trang đồng bộ với URL (useSearchParams).
 * Đổi bộ lọc dùng window.history.pushState — Next.js đồng bộ useSearchParams mà không tải lại trang,
 * nút Back/Forward của trình duyệt quay lại đúng bộ lọc trước đó, F5 giữ nguyên kết quả.
 */
export function ProductCatalog() {
  const searchParams = useSearchParams();
  const filters = useMemo(() => parseCatalogFilters(searchParams), [searchParams]);
  const params = useMemo(() => toFilterParams(filters), [filters]);
  const query = useProductList(params);
  const [panelOpen, setPanelOpen] = useState(false);
  const panelId = useId();

  function navigate(next: CatalogFilters, scrollToResults = false) {
    const search = catalogQueryString(next);
    window.history.pushState(null, '', search ? `/products?${search}` : '/products');
    if (scrollToResults) {
      document.getElementById('catalog-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
  // Đổi bất kỳ bộ lọc nào → quay về trang 1
  const update = (patch: Partial<CatalogFilters>) => navigate({ ...filters, ...patch, page: 1 });
  const resetFilters = () => navigate({ ...filters, category: [], shop: [], cert: false, page: 1 });
  const showAll = () => navigate(DEFAULT_FILTERS);
  const goToPage = (page: number) => navigate({ ...filters, page }, true);

  const data = query.data;
  const total = data?.meta.total;
  // Facet cửa hàng đếm theo các bộ lọc KHÁC cửa hàng → chỉ tính các shop đang được chọn (nếu có) còn sản phẩm
  const shopCount =
    data?.facets.shops.filter(
      (shop) => shop.productCount > 0 && (filters.shop.length === 0 || filters.shop.includes(shop.slug)),
    ).length ?? 0;
  const hasConditions = activeFilterCount(filters) > 0 || filters.q !== '';

  let results;
  if (query.isPending) {
    results = <ProductGridSkeleton />;
  } else if (!data) {
    results = (
      <div className="space-y-3">
        <ErrorMessage error={query.error} />
        <Button variant="outline" onClick={() => void query.refetch()}>
          <RotateCcw className="size-4" aria-hidden />
          Thử lại
        </Button>
      </div>
    );
  } else if (data.items.length === 0 && data.meta.total > 0) {
    results = (
      <EmptyState
        icon={<SearchX className="size-6" aria-hidden />}
        title={`Trang ${filters.page} không có sản phẩm`}
        description={`Danh sách hiện có ${data.meta.totalPages} trang.`}
      >
        <Button onClick={() => goToPage(1)}>Về trang đầu</Button>
      </EmptyState>
    );
  } else if (data.items.length === 0) {
    results = (
      <EmptyState
        icon={<SearchX className="size-6" aria-hidden />}
        title="Không tìm thấy sản phẩm phù hợp"
        description="Chưa có dữ liệu phù hợp; thử đặt lại bộ lọc hoặc dùng từ khóa khác."
      >
        {activeFilterCount(filters) > 0 && (
          <Button variant="outline" onClick={resetFilters}>
            Xóa bộ lọc
          </Button>
        )}
        {hasConditions && <Button onClick={showAll}>Xem tất cả sản phẩm</Button>}
      </EmptyState>
    );
  } else {
    results = (
      <div
        aria-busy={query.isPlaceholderData}
        className={cn('transition-opacity', query.isPlaceholderData && 'opacity-60')}
      >
        <ProductGrid products={data.items} />
        <Pagination
          page={filters.page}
          total={data.meta.total}
          pageSize={data.meta.limit}
          onChange={goToPage}
        />
      </div>
    );
  }

  return (
    <section className="space-y-5">
      <nav aria-label="Breadcrumb" className="text-sm text-gray-600">
        <ol className="flex items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-primary-900 hover:underline">
              Trang chủ
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li aria-current="page">Khám phá</li>
        </ol>
      </nav>

      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">
            {filters.q ? `Kết quả tìm kiếm cho “${filters.q}”` : 'Khám phá sản phẩm'}
          </h1>
          <p className="text-sm text-gray-600" aria-live="polite">
            {total === undefined
              ? 'Đang tải sản phẩm…'
              : `${total.toLocaleString('vi-VN')} sản phẩm · ${shopCount} cửa hàng`}
          </p>
        </div>
        <ProductToolbar
          panelId={panelId}
          open={panelOpen}
          filters={filters}
          onToggle={() => setPanelOpen((open) => !open)}
          onChange={update}
        />
      </header>

      <ActiveFilterChips filters={filters} facets={data?.facets} onChange={update} />

      <div className="lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start lg:gap-6">
        <ProductFilter
          id={panelId}
          open={panelOpen}
          filters={filters}
          facets={data?.facets}
          total={total}
          onChange={update}
          onReset={resetFilters}
        />
        <div id="catalog-results" className="scroll-mt-6">
          {results}
        </div>
      </div>
    </section>
  );
}
