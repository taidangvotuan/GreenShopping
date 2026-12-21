'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Pagination } from '../../../shared/components/ui/pagination';
import { SearchInput } from '../../../shared/components/ui/search-input';
import { Select } from '../../../shared/components/ui/select';
import { useDebounce } from '../../../shared/hooks/use-debounce';
import { formatVnd } from '../../../shared/utils/currency.util';
import { panel, primaryLink } from '../../cart-order/components/checkout-summary';
import { useSellerProductActions, useSellerProducts } from '../hooks/use-seller-products';
import { useMyShops } from '../hooks/use-shop';
import type { ProductStatus, SellerProduct } from '../types';
import { MetaBadge, productStatusMeta } from './green-status';

const PAGE_SIZE = 20;

function RowActions({ product }: { product: SellerProduct }) {
  const actions = useSellerProductActions(product.id);
  const canToggle = product.status === 'ACTIVE' || product.status === 'HIDDEN';
  const canSubmit = product.status === 'DRAFT' || product.status === 'SUSPENDED';
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={`/seller/products/${product.id}`} className="inline-flex min-h-10 items-center rounded-lg border border-gray-300 px-3 text-sm font-medium text-primary-900 hover:bg-primary-50">
        Quản lý
      </Link>
      {canToggle && (
        <Button
          size="sm"
          variant="ghost"
          isLoading={actions.visibility.isPending}
          onClick={() => actions.visibility.mutate(product.status === 'HIDDEN')}
        >
          {product.status === 'HIDDEN' ? 'Hiện' : 'Ẩn'}
        </Button>
      )}
      {canSubmit && (
        <Button size="sm" variant="ghost" isLoading={actions.submit.isPending} onClick={() => actions.submit.mutate()}>
          Gửi duyệt
        </Button>
      )}
      <ErrorMessage error={actions.visibility.error ?? actions.submit.error} />
    </div>
  );
}

/** /seller/products — UC-11: sản phẩm của shop (mọi trạng thái), lọc, ẩn/hiện, gửi duyệt. */
export function SellerProductList({ initialShopId }: { initialShopId?: string }) {
  const router = useRouter();
  const shops = useMyShops();
  const activeShops = shops.data?.filter((shop) => shop.status === 'ACTIVE') ?? [];
  const [selected, setSelected] = useState<string | undefined>(initialShopId);
  const shopId = activeShops.some((shop) => shop.id === selected) ? selected : activeShops[0]?.id;
  const [status, setStatus] = useState<ProductStatus | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search.trim(), 300);
  const products = useSellerProducts(shopId, { status, search: debounced, page, limit: PAGE_SIZE });

  if (shops.isPending) return <p role="status">Đang tải shop…</p>;
  if (!activeShops.length) {
    return (
      <EmptyState
        title="Chưa có shop đang hoạt động"
        description="Shop cần được nhân viên vận hành duyệt trước khi đăng sản phẩm."
      >
        <Link href="/seller/shop" className={primaryLink}>
          Xem trạng thái shop
        </Link>
      </EmptyState>
    );
  }

  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Sản phẩm</h1>
          <p className="mt-1 text-sm text-gray-600">
            Sản phẩm mới ở trạng thái nháp; khai báo hồ sơ xanh rồi gửi duyệt để mở bán.
          </p>
        </div>
        <Link href={`/seller/products/create?shop=${shopId}`} className={primaryLink}>
          Thêm sản phẩm
        </Link>
      </header>

      <div className={`${panel} grid gap-3 sm:grid-cols-3`}>
        {activeShops.length > 1 && (
          <Select
            label="Shop"
            value={shopId}
            onChange={(event) => {
              setSelected(event.target.value);
              setPage(1);
              router.replace(`/seller/products?shop=${event.target.value}`);
            }}
          >
            {activeShops.map((shop) => (
              <option key={shop.id} value={shop.id}>
                {shop.name}
              </option>
            ))}
          </Select>
        )}
        <Select
          label="Trạng thái"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as ProductStatus | '');
            setPage(1);
          }}
        >
          <option value="">Tất cả trạng thái</option>
          {(Object.keys(productStatusMeta) as ProductStatus[]).map((value) => (
            <option key={value} value={value}>
              {productStatusMeta[value].label}
            </option>
          ))}
        </Select>
        <SearchInput
          label="Tìm sản phẩm"
          placeholder="Tên sản phẩm"
          value={search}
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      </div>

      <ErrorMessage error={products.error} />
      {products.isPending && <p role="status">Đang tải sản phẩm…</p>}
      {products.data?.items.length === 0 && (
        <EmptyState title="Chưa có sản phẩm phù hợp" description="Thêm sản phẩm đầu tiên hoặc đổi bộ lọc." />
      )}
      {!!products.data?.items.length && (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[62rem] text-left text-sm">
            <thead className="bg-gray-100 text-gray-700">
              <tr>
                {['Sản phẩm', 'Trạng thái', 'Giá', 'Tồn kho', 'Green Score', 'Hồ sơ chờ duyệt', 'Thao tác'].map((title) => (
                  <th key={title} scope="col" className="p-3">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {products.data.items.map((product) => {
                const pending = product.pending.certifications + product.pending.evidences + product.pending.claims;
                return (
                  <tr key={product.id} className="border-t border-gray-100 align-top">
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        {product.imageUrl && <img src={product.imageUrl} alt="" className="size-12 rounded object-cover" />}
                        <div>
                          <p className="font-semibold">{product.name}</p>
                          <p className="text-xs text-gray-600">{product.category?.name ?? 'Chưa phân loại'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      <MetaBadge meta={productStatusMeta[product.status]} />
                      {product.suspendedReason && (
                        <p className="mt-1 max-w-56 text-xs text-red-800">Lý do: {product.suspendedReason}</p>
                      )}
                    </td>
                    <td className="p-3 whitespace-nowrap tabular-nums">{formatVnd(product.price)}</td>
                    <td className="p-3 tabular-nums">{product.stock}</td>
                    <td className="p-3">
                      {product.greenScore !== null
                        ? `${product.greenScore}/100`
                        : product.greenEvaluationStatus === 'INCOMPLETE'
                          ? 'Chưa đủ tiêu chí'
                          : '—'}
                    </td>
                    <td className="p-3">{pending ? `${pending} hồ sơ` : '—'}</td>
                    <td className="p-3">
                      <RowActions product={product} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {products.data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={products.data.meta.total} onChange={setPage} />
      )}
    </section>
  );
}
