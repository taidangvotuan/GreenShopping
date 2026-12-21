'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Store } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Pagination } from '../../../shared/components/ui/pagination';
import { SearchInput } from '../../../shared/components/ui/search-input';
import { useDebounce } from '../../../shared/hooks/use-debounce';
import { shopApi, shopKeys } from '../services/shop-api';

export function ShopDirectory() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim());
  const shops = useQuery({
    queryKey: shopKeys.list(page, debounced),
    queryFn: () => shopApi.list(page, debounced),
    placeholderData: keepPreviousData,
  });

  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-bold sm:text-3xl">Cửa hàng</h1>
      <div className="max-w-xl">
        <SearchInput
          label="Tìm cửa hàng"
          placeholder="Tên hoặc giới thiệu cửa hàng"
          value={search}
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      </div>
      {shops.isPending ? (
        <p role="status" className="text-sm text-gray-600">Đang tải cửa hàng…</p>
      ) : !shops.data ? (
        <div className="space-y-3">
          <ErrorMessage error={shops.error} />
          <Button variant="outline" onClick={() => void shops.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <div aria-busy={shops.isPlaceholderData}>
          <ErrorMessage error={shops.error} />
          {shops.data.items.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shops.data.items.map((shop) => (
                <li key={shop.id}>
                  <Link
                    href={`/shops/${shop.id}`}
                    className="flex h-full items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 hover:border-primary-600 focus-visible:outline-2 focus-visible:outline-primary-600"
                  >
                    <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-primary-50 text-primary-800">
                      {shop.logoUrl ? (
                        <img src={shop.logoUrl} alt="" width={44} height={44} className="size-full object-cover" />
                      ) : <Store className="size-5" aria-hidden />}
                    </span>
                    <span className="min-w-0">
                      <span className="block break-words font-semibold text-primary-900">{shop.name}</span>
                      {shop.description && (
                        <span className="mt-1 line-clamp-2 break-words text-sm text-gray-600">{shop.description}</span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : debounced ? (
            <EmptyState title="Không tìm thấy cửa hàng phù hợp" description="Kiểm tra lại tên cửa hàng." />
          ) : <EmptyState title={page === 1 ? 'Chưa có cửa hàng đang hoạt động' : 'Trang này chưa có cửa hàng'} />}
          <Pagination page={page} total={shops.data.meta.total} pageSize={shops.data.meta.limit} onChange={setPage} />
        </div>
      )}
    </section>
  );
}
