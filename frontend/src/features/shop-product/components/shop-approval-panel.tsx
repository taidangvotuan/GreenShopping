'use client';

import { useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Pagination } from '../../../shared/components/ui/pagination';
import { formatVnd } from '../../../shared/utils/currency.util';
import { dateTime, panel } from '../../cart-order/components/checkout-summary';
import { useReviewShop, useShopApprovals } from '../hooks/use-shop';
import type { ShopApprovalItem, ShopStatus } from '../types';
import { MetaBadge, shopStatusMeta } from './green-status';
import { ReasonForm } from './reason-form';

const TABS: ShopStatus[] = ['PENDING', 'ACTIVE', 'REJECTED'];

function ApprovalCard({ shop }: { shop: ShopApprovalItem }) {
  const review = useReviewShop();
  const [rejecting, setRejecting] = useState(false);
  return (
    <article className={`${panel} space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            <span aria-hidden className="inline-block size-4 rounded-full border border-gray-300" style={{ backgroundColor: shop.brandColor ?? '#fff' }} />
            {shop.name} <MetaBadge meta={shopStatusMeta[shop.status]} />
          </p>
          <p className="text-sm text-gray-600">
            /{shop.slug} · Phí giao {formatVnd(shop.shippingFee)} · Gửi lúc {dateTime(shop.createdAt)}
          </p>
          <p className="text-sm">
            Chủ shop: <b>{shop.owner.fullName}</b> · {shop.owner.email}
            {shop.owner.phone && ` · ${shop.owner.phone}`}
          </p>
          {shop.description && <p className="text-sm text-gray-700">{shop.description}</p>}
          {shop.reviewNote && (
            <p className="text-sm text-red-800">
              {shop.status === 'REJECTED' ? 'Lý do từ chối: ' : 'Lần trước bị từ chối vì: '}
              {shop.reviewNote}
            </p>
          )}
        </div>
        {shop.logoUrl && <img src={shop.logoUrl} alt={`Logo ${shop.name}`} className="size-16 rounded-lg border object-cover" />}
      </div>
      {shop.status === 'PENDING' &&
        (rejecting ? (
          <ReasonForm
            label="Lý do từ chối (chủ shop sẽ thấy)"
            submitLabel="Xác nhận từ chối"
            isPending={review.isPending}
            onCancel={() => setRejecting(false)}
            onSubmit={(reason) => review.mutate({ shopId: shop.id, reason })}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button isLoading={review.isPending} onClick={() => review.mutate({ shopId: shop.id })}>
              Duyệt shop
            </Button>
            <Button variant="outline" onClick={() => setRejecting(true)}>
              Từ chối
            </Button>
          </div>
        ))}
      <ErrorMessage error={review.error} />
    </article>
  );
}

/** /admin/shops — UC-15 (Staff/Admin): duyệt PENDING → ACTIVE (cấp vai trò Người bán) hoặc từ chối kèm lý do. */
export function ShopApprovalPanel() {
  const [status, setStatus] = useState<ShopStatus>('PENDING');
  const [page, setPage] = useState(1);
  const query = useShopApprovals(status, page);
  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="text-3xl font-bold">Duyệt hồ sơ mở shop</h1>
        <p className="mt-1 text-sm text-gray-600">
          Duyệt shop sẽ cấp thêm vai trò Người bán cho chủ shop (giữ nguyên vai trò Khách hàng).
        </p>
      </header>
      <div role="tablist" aria-label="Trạng thái hồ sơ" className="flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={status === tab}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${status === tab ? 'bg-primary-900 text-white' : 'bg-white text-gray-700 ring-1 ring-gray-200'}`}
            onClick={() => {
              setStatus(tab);
              setPage(1);
            }}
          >
            {shopStatusMeta[tab].label}
          </button>
        ))}
      </div>
      <ErrorMessage error={query.error} />
      {query.isPending && <p role="status">Đang tải hồ sơ…</p>}
      {query.data?.items.length === 0 && <EmptyState title="Không có hồ sơ nào" />}
      {query.data?.items.map((shop) => <ApprovalCard key={shop.id} shop={shop} />)}
      {query.data && (
        <Pagination page={page} pageSize={query.data.meta.limit} total={query.data.meta.total} onChange={setPage} />
      )}
    </section>
  );
}
