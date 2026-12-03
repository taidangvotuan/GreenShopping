'use client';

import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Pagination } from '../../../shared/components/ui/pagination';
import { Select } from '../../../shared/components/ui/select';
import { useDebounce } from '../../../shared/hooks/use-debounce';
import { formatVnd } from '../../../shared/utils/currency.util';
import { panel } from '../../cart-order/components/checkout-summary';
import { useManagedProducts, useProductModeration } from '../hooks/use-moderation';
import type { ManagedProduct, ProductStatus } from '../types';
import { MetaBadge, productStatusMeta } from './green-status';
import { ReasonForm } from './reason-form';

const PAGE_SIZE = 20;

function ProductRow({ product, isAdmin }: { product: ManagedProduct; isAdmin: boolean }) {
  const { suspend, restore } = useProductModeration();
  const [suspending, setSuspending] = useState(false);
  const canSuspend = ['ACTIVE', 'HIDDEN', 'PENDING_REVIEW'].includes(product.status);
  return (
    <li className={`${panel} space-y-3`}>
      <div className="flex flex-wrap items-start gap-4">
        {product.imageUrl && <img src={product.imageUrl} alt="" className="size-14 rounded object-cover" />}
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            {product.name} <MetaBadge meta={productStatusMeta[product.status]} />
          </p>
          <p className="text-sm text-gray-600">
            {product.shop.name} ({product.shop.owner.fullName}) · {formatVnd(product.price)} · Tồn {product.stock}
            {product.greenScore !== null && ` · Green Score ${product.greenScore}`}
          </p>
          {product.suspendedReason && <p className="text-sm text-red-800">Lý do tạm gỡ: {product.suspendedReason}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/green-moderation/${product.id}`} className="inline-flex h-8 items-center rounded-lg border border-gray-300 px-3 text-sm font-medium text-primary-900 hover:bg-primary-50">
            Hồ sơ xanh
          </Link>
          {canSuspend && !suspending && (
            <Button size="sm" variant="danger" onClick={() => setSuspending(true)}>
              Tạm gỡ
            </Button>
          )}
          {product.status === 'SUSPENDED' && isAdmin && (
            <Button
              size="sm"
              isLoading={restore.isPending}
              onClick={() => restore.mutate({ productId: product.id, note: 'Khôi phục sau khi kiểm tra' })}
            >
              Khôi phục
            </Button>
          )}
        </div>
      </div>
      {suspending && (
        <ReasonForm
          label="Lý do tạm gỡ (bắt buộc, Seller sẽ thấy)"
          submitLabel="Xác nhận tạm gỡ"
          isPending={suspend.isPending}
          onCancel={() => setSuspending(false)}
          onSubmit={(reason) =>
            suspend.mutate({ productId: product.id, reason }, { onSuccess: () => setSuspending(false) })
          }
        />
      )}
      {product.status === 'SUSPENDED' && !isAdmin && (
        <p className="text-xs text-gray-600">Chỉ Quản trị viên được khôi phục; Seller có thể sửa và gửi duyệt lại.</p>
      )}
      <ErrorMessage error={suspend.error ?? restore.error} />
    </li>
  );
}

/** /admin/products — UC-22: tra cứu sản phẩm toàn sàn, Staff tạm gỡ (lý do bắt buộc), Admin khôi phục. */
export function ProductViolationPanel({ isAdmin }: { isAdmin: boolean }) {
  const [status, setStatus] = useState<ProductStatus | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search.trim(), 300);
  const query = useManagedProducts({ status, search: debounced, page, limit: PAGE_SIZE });
  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-3xl font-bold">Gỡ và khôi phục sản phẩm vi phạm</h1>
        <p className="mt-1 text-sm text-gray-600">
          Sản phẩm bị tạm gỡ biến khỏi tìm kiếm và giỏ hàng nhưng không ảnh hưởng đơn đang xử lý. Mọi thao tác được ghi
          nhật ký kiểm toán.
        </p>
      </header>
      <div className={`${panel} grid gap-3 sm:grid-cols-2`}>
        <Select
          label="Trạng thái"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as ProductStatus | '');
            setPage(1);
          }}
        >
          <option value="">Tất cả</option>
          {(Object.keys(productStatusMeta) as ProductStatus[]).map((value) => (
            <option key={value} value={value}>
              {productStatusMeta[value].label}
            </option>
          ))}
        </Select>
        <Input
          label="Tìm theo tên sản phẩm hoặc shop"
          value={search}
          maxLength={100}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
      </div>
      <ErrorMessage error={query.error} />
      {query.isPending && <p role="status">Đang tải sản phẩm…</p>}
      {query.data?.items.length === 0 && <EmptyState title="Không có sản phẩm phù hợp" />}
      <ul className="space-y-2">
        {query.data?.items.map((product) => <ProductRow key={product.id} product={product} isAdmin={isAdmin} />)}
      </ul>
      {query.data && <Pagination page={page} pageSize={PAGE_SIZE} total={query.data.meta.total} onChange={setPage} />}
    </section>
  );
}
