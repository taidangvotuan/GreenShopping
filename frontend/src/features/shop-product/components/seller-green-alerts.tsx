'use client';

import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { SearchInput } from '../../../shared/components/ui/search-input';
import { formatDateOnly } from '../../../shared/utils/date.util';
import { matchesSearch } from '../../../shared/utils/search.util';
import { useCurrentUser } from '../../auth-user';
import { StatusBadge } from '../../cart-order/components/order-status-timeline';
import { panel, primaryLink } from '../../cart-order/components/checkout-summary';
import { useGreenAlerts, useSellerProducts } from '../hooks/use-seller-products';
import { useMyShops } from '../hooks/use-shop';
import type { AlertType } from '../types';
import { MetaBadge, shopStatusMeta } from './green-status';

const alertMeta: Record<AlertType, { label: string; tone: 'red' | 'amber' | 'purple' | 'neutral' }> = {
  PRODUCT_SUSPENDED: { label: 'Bị tạm gỡ', tone: 'red' },
  REJECTED: { label: 'Bị từ chối', tone: 'red' },
  NEEDS_INFO: { label: 'Cần bổ sung', tone: 'purple' },
  EXPIRED: { label: 'Đã hết hạn', tone: 'neutral' },
  EXPIRING_SOON: { label: 'Sắp hết hạn', tone: 'amber' },
};

/**
 * /seller/certifications — FR-25 / UC-11: cảnh báo hồ sơ xanh cần xử lý (từ chối, hết hạn, sắp hết hạn trong 30 ngày,
 * cần bổ sung) và sản phẩm bị tạm gỡ, kèm lý do để Seller khắc phục và nộp lại.
 */
export function SellerGreenAlerts({ compact = false }: { compact?: boolean }) {
  const alerts = useGreenAlerts();
  const [search, setSearch] = useState('');
  const items = compact
    ? alerts.data?.slice(0, 5)
    : alerts.data?.filter((alert) =>
        matchesSearch(search, alert.title, alert.productName, alert.shopName, alertMeta[alert.type].label),
      );
  return (
    <section className={compact ? `${panel} space-y-3` : 'mx-auto max-w-5xl space-y-5'}>
      <header>
        <h1 className={compact ? 'text-lg font-semibold' : 'text-3xl font-bold'}>Hồ sơ xanh cần xử lý</h1>
        {!compact && (
          <p className="mt-1 text-sm text-gray-600">
            Hệ thống tự chuyển hồ sơ quá hạn sang “Hết hạn” và tính lại Green Score. Nộp hồ sơ mới để giữ nhãn xanh.
          </p>
        )}
      </header>
      <ErrorMessage error={alerts.error} />
      {alerts.isPending && <p role="status">Đang tải cảnh báo…</p>}
      {alerts.data?.length === 0 && (
        <EmptyState title="Không có hồ sơ cần xử lý" description="Mọi chứng nhận và minh chứng đều còn hiệu lực." />
      )}
      {!compact && !!alerts.data?.length && (
        <div className="max-w-xl">
          <SearchInput
            label="Tìm hồ sơ xanh"
            placeholder="Tên sản phẩm, chứng nhận, minh chứng, shop hoặc trạng thái"
            value={search}
            onSearch={setSearch}
          />
        </div>
      )}
      {!!alerts.data?.length && items?.length === 0 && (
        <EmptyState title="Không tìm thấy hồ sơ phù hợp" description="Kiểm tra lại từ khóa." />
      )}
      <ul className="space-y-2">
        {items?.map((alert) => (
          <li key={`${alert.itemType}-${alert.itemId}`} className="rounded-lg border border-gray-200 bg-white p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">
                {alert.title} · <span className="font-normal">{alert.productName}</span>
              </p>
              <StatusBadge label={alertMeta[alert.type].label} tone={alertMeta[alert.type].tone} />
            </div>
            <p className="text-gray-600">
              {alert.shopName}
              {alert.date && ` · Hiệu lực đến ${formatDateOnly(alert.date)}`}
            </p>
            {alert.note && <p className="text-gray-800">Lý do: {alert.note}</p>}
            <Link href={`/seller/products/${alert.productId}`} className="text-primary-900 underline">
              Mở hồ sơ sản phẩm
            </Link>
          </li>
        ))}
      </ul>
      {compact && (alerts.data?.length ?? 0) > 5 && (
        <Link href="/seller/certifications" className="text-sm text-primary-900 underline">
          Xem tất cả {alerts.data?.length} cảnh báo
        </Link>
      )}
    </section>
  );
}

/** /seller/dashboard — tổng quan shop, số sản phẩm theo trạng thái và cảnh báo hồ sơ xanh. */
export function SellerDashboard() {
  const { user } = useCurrentUser();
  const shops = useMyShops();
  const firstActive = shops.data?.find((shop) => shop.status === 'ACTIVE');
  const pendingReview = useSellerProducts(firstActive?.id, { status: 'PENDING_REVIEW', limit: 1 });
  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Kênh người bán</h1>
          <p className="mt-1 text-sm text-gray-600">Quản lý shop, sản phẩm xanh và hồ sơ chứng nhận.</p>
        </div>
        {firstActive && (
          <Link href={`/seller/products/create?shop=${firstActive.id}`} className={primaryLink}>
            Thêm sản phẩm
          </Link>
        )}
      </header>
      <ErrorMessage error={shops.error} />
      {shops.data?.length === 0 && (
        <EmptyState title="Bạn chưa có shop">
          {user?.roles.includes('SELLER') && (
            <Link href="/account/open-shop" className={primaryLink}>
              Mở shop
            </Link>
          )}
        </EmptyState>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {shops.data?.map((shop) => (
          <li key={shop.id} className={`${panel} space-y-2`}>
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              {shop.name} <MetaBadge meta={shopStatusMeta[shop.status]} />
            </p>
            <p className="text-sm text-gray-700">
              {shop.productCounts.total} sản phẩm · {shop.productCounts.ACTIVE ?? 0} đang bán ·{' '}
              {shop.productCounts.PENDING_REVIEW ?? 0} chờ duyệt · {shop.productCounts.SUSPENDED ?? 0} bị tạm gỡ
            </p>
            {shop.status === 'ACTIVE' ? (
              <Link href={`/seller/products?shop=${shop.id}`} className="text-sm text-primary-900 underline">
                Quản lý sản phẩm
              </Link>
            ) : (
              <Link href="/seller/shop" className="text-sm text-primary-900 underline">
                Xem hồ sơ shop
              </Link>
            )}
          </li>
        ))}
      </ul>
      {firstActive && pendingReview.data && pendingReview.data.meta.total > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {pendingReview.data.meta.total} sản phẩm của {firstActive.name} đang chờ kiểm duyệt.
        </p>
      )}
      <SellerGreenAlerts compact />
    </section>
  );
}
