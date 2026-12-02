'use client';

import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Store } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Pagination } from '../../../shared/components/ui/pagination';
import { PAGE_SIZE } from '../filter-params';
import { useProductList } from '../hooks/use-products';
import { shopApi, shopKeys } from '../services/shop-api';
import { ProductGrid, ProductGridSkeleton } from './product-grid';

export function PublicShop({ id }: { id: string }) {
  const shop = useQuery({
    queryKey: shopKeys.detail(id),
    queryFn: () => shopApi.get(id),
    retry: (failures, error) =>
      !(isAxiosError(error) && error.response?.status === 404) && failures < 2,
  });

  if (shop.isPending) {
    return (
      <p role="status" className="text-sm text-gray-600">
        Đang tải cửa hàng…
      </p>
    );
  }
  if (isAxiosError(shop.error) && shop.error.response?.status === 404) {
    return (
      <EmptyState
        icon={<Store className="size-6" aria-hidden />}
        title="Cửa hàng không khả dụng"
        description="Cửa hàng này chưa mở hoặc không còn hoạt động."
      >
        <Link href="/products" className="font-semibold text-primary-900 underline">
          Khám phá sản phẩm
        </Link>
      </EmptyState>
    );
  }
  if (!shop.data) {
    return (
      <div className="space-y-3">
        <ErrorMessage error={shop.error} />
        <Button variant="outline" onClick={() => void shop.refetch()}>
          Thử lại
        </Button>
      </div>
    );
  }

  const { name, description, logoUrl, verifiedAt, slug } = shop.data;

  return (
    <section className="space-y-6">
      <nav aria-label="Đường dẫn" className="text-sm text-gray-600">
        <Link href="/" className="hover:underline">
          Trang chủ
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{name}</span>
      </nav>
      <header className="flex flex-wrap items-start gap-4 rounded-xl border border-primary-100 bg-primary-50 p-5 sm:p-7">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-white text-primary-800">
          {logoUrl ? (
            <img src={logoUrl} alt="" width={64} height={64} className="size-full object-cover" />
          ) : (
            <Store className="size-7" aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <h1 className="break-words text-2xl font-bold sm:text-3xl">{name}</h1>
          {verifiedAt && (
            <p className="text-sm font-semibold text-primary-800">Cửa hàng đã xác minh</p>
          )}
          {description && (
            <p className="whitespace-pre-line break-words text-sm text-gray-700 sm:text-base">
              {description}
            </p>
          )}
        </div>
      </header>
      <ShopProducts key={slug} slug={slug} />
    </section>
  );
}

function ShopProducts({ slug }: { slug: string }) {
  const [page, setPage] = useState(1);
  const products = useProductList({ shopSlug: slug, page, limit: PAGE_SIZE });
  const data = products.data;

  return (
    <section aria-labelledby="shop-products" className="space-y-4">
      <h2 id="shop-products" className="text-xl font-bold">
        Sản phẩm của cửa hàng
      </h2>
      {products.isPending ? (
        <div role="status" aria-label="Đang tải sản phẩm">
          <ProductGridSkeleton count={6} />
        </div>
      ) : !data ? (
        <div className="space-y-3">
          <ErrorMessage error={products.error} />
          <Button variant="outline" onClick={() => void products.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : data.meta.total === 0 ? (
        <EmptyState title="Cửa hàng chưa có sản phẩm đang bán" />
      ) : (
        <div
          aria-busy={products.isPlaceholderData}
          className={products.isPlaceholderData ? 'opacity-60' : undefined}
        >
          {data.items.length > 0 ? (
            <ProductGrid products={data.items} />
          ) : (
            <EmptyState title="Trang này không có sản phẩm">
              <Button variant="outline" onClick={() => setPage(1)}>
                Về trang đầu
              </Button>
            </EmptyState>
          )}
          <Pagination
            page={page}
            total={data.meta.total}
            pageSize={data.meta.limit}
            onChange={setPage}
          />
        </div>
      )}
    </section>
  );
}
