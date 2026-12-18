'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { ShopIcon } from '../ui/shop-icon';

const CATALOG_PATH = '/products';

/**
 * Ô "Tìm sản phẩm, cửa hàng…" trên Header, nối với bộ lọc của trang Khám phá:
 *  - đang ở /products: giữ các bộ lọc đang chọn (danh mục, shop, chứng nhận, sắp xếp), về trang 1;
 *  - trang khác: mở /products?q=... ;
 *  - ô nhập luôn hiển thị từ khóa hiện tại trên URL (kể cả khi bỏ chip từ khóa hoặc bấm Back).
 */
export function HeaderSearch() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const onCatalog = pathname === CATALOG_PATH;
  const current = onCatalog ? (searchParams.get('q') ?? '') : '';

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    const params = new URLSearchParams(onCatalog ? searchParams.toString() : '');
    if (term) params.set('q', term);
    else params.delete('q');
    params.delete('page');
    const query = params.toString();
    router.push(query ? `${CATALOG_PATH}?${query}` : CATALOG_PATH);
  }

  // key: đổi từ khóa trên URL → dựng lại ô nhập với giá trị mới (ô nhập không bị điều khiển)
  return <SearchForm key={current} defaultValue={current} onSubmit={onSubmit} />;
}

/** Form thuần: dùng làm fallback khi chưa hydrate (vẫn hoạt động như form GET tới /products). */
export function SearchForm({
  defaultValue = '',
  onSubmit,
}: {
  defaultValue?: string;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form
      action={CATALOG_PATH}
      role="search"
      onSubmit={onSubmit}
      className="order-last flex w-full items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 focus-within:border-primary-900 focus-within:ring-2 focus-within:ring-primary-100 lg:order-0 lg:w-auto lg:flex-1"
    >
      <button type="submit" aria-label="Tìm kiếm sản phẩm" className="py-2">
        <ShopIcon name="search" />
      </button>
      <input
        name="q"
        type="search"
        defaultValue={defaultValue}
        maxLength={100}
        aria-label="Tìm sản phẩm, cửa hàng"
        placeholder="Tìm sản phẩm, cửa hàng…"
        className="min-w-0 flex-1 py-2 text-sm outline-none"
      />
    </form>
  );
}
