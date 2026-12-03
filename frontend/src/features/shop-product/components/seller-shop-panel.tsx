'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { tokenStorage } from '../../../shared/lib/token-storage';
import { formatVnd } from '../../../shared/utils/currency.util';
import { authApi, currentUserQueryKey, useCurrentUser } from '../../auth-user';
import { dateTime, panel, primaryLink } from '../../cart-order/components/checkout-summary';
import { useMyShops, useRegisterShop, useUpdateShop } from '../hooks/use-shop';
import type { OwnedShop } from '../types';
import { MetaBadge, productStatusMeta, shopStatusMeta } from './green-status';
import { ShopForm } from './shop-form';

function ShopSummary({ shop }: { shop: OwnedShop }) {
  return (
    <div className="flex flex-wrap items-start gap-4">
      {shop.logoUrl ? (
        <img src={shop.logoUrl} alt="" className="size-14 rounded-lg border border-gray-200 object-cover" />
      ) : (
        <span
          aria-hidden
          className="grid size-14 place-items-center rounded-lg text-lg font-bold text-white"
          style={{ backgroundColor: shop.brandColor ?? '#14532d' }}
        >
          {shop.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
          {shop.name} <MetaBadge meta={shopStatusMeta[shop.status]} />
        </p>
        <p className="text-sm text-gray-600">
          /{shop.slug} · Phí giao {formatVnd(shop.shippingFee)} · Đăng ký {dateTime(shop.createdAt)}
          {shop.verifiedAt && ` · Xác minh ${dateTime(shop.verifiedAt)}`}
        </p>
        {shop.description && <p className="text-sm text-gray-700">{shop.description}</p>}
      </div>
    </div>
  );
}

function RejectionNote({ shop }: { shop: OwnedShop }) {
  if (!shop.reviewNote) return null;
  return (
    <p role="note" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
      <b>{shop.status === 'REJECTED' ? 'Lý do từ chối: ' : 'Phản hồi lần duyệt trước: '}</b>
      {shop.reviewNote}
    </p>
  );
}

/**
 * /account/open-shop — UC-15 phía Customer: gửi hồ sơ mở shop (PENDING), theo dõi kết quả duyệt, sửa hồ sơ bị từ chối
 * để gửi lại. Khi shop được duyệt, tài khoản có thêm vai trò Người bán (cần đăng nhập lại để cập nhật phiên).
 */
export function OpenShopPanel() {
  const router = useRouter();
  const cache = useQueryClient();
  const { user } = useCurrentUser();
  const shops = useMyShops(!!user);
  const register = useRegisterShop();
  const update = useUpdateShop();
  const [editing, setEditing] = useState<string | null>(null);

  // Vai trò có thể vừa đổi (Staff duyệt shop) → đọc lại /auth/me thay vì dùng bản lưu tạm
  useEffect(() => {
    void cache.invalidateQueries({ queryKey: currentUserQueryKey });
  }, [cache]);

  const isSeller = !!user?.roles.includes('SELLER');
  const staleSession = isSeller && !tokenStorage.getRoles().includes('SELLER');
  const hasPending = shops.data?.some((shop) => shop.status === 'PENDING');

  async function relogin() {
    try {
      await authApi.logout();
    } catch {
      /* token hết hạn vẫn đăng nhập lại được */
    }
    tokenStorage.clear();
    cache.clear();
    router.replace('/login?redirect=%2Fseller%2Fdashboard');
  }

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <header>
        <h1 className="text-3xl font-bold">Mở shop trên Green Shopping</h1>
        <p className="mt-1 text-gray-600">
          Gửi thông tin shop để nhân viên vận hành xác minh. Sau khi được duyệt, bạn có thể đăng sản phẩm xanh và khai
          báo chứng nhận, minh chứng.
        </p>
      </header>

      {isSeller && (
        <div className="space-y-2 rounded-xl bg-primary-100 p-4 text-sm text-primary-900">
          <p className="font-semibold">Tài khoản của bạn đã có vai trò Người bán.</p>
          {staleSession ? (
            <>
              <p>Phiên đăng nhập hiện tại được tạo trước khi shop được duyệt. Đăng nhập lại để vào Kênh người bán.</p>
              <Button size="sm" onClick={() => void relogin()}>
                Đăng nhập lại
              </Button>
            </>
          ) : (
            <Link href="/seller/dashboard" className={primaryLink}>
              Vào Kênh người bán
            </Link>
          )}
        </div>
      )}

      <ErrorMessage error={shops.error} />
      {shops.isPending && <p role="status">Đang tải hồ sơ shop…</p>}
      {shops.data?.map((shop) => (
        <article key={shop.id} className={`${panel} space-y-3`}>
          <ShopSummary shop={shop} />
          <RejectionNote shop={shop} />
          {shop.status === 'PENDING' && (
            <p className="text-sm text-amber-800">Hồ sơ đang chờ duyệt. Bạn vẫn có thể chỉnh sửa thông tin.</p>
          )}
          {(shop.status === 'PENDING' || shop.status === 'REJECTED') &&
            (editing === shop.id ? (
              <ShopForm
                shop={shop}
                submitLabel={shop.status === 'REJECTED' ? 'Cập nhật và gửi duyệt lại' : 'Lưu thay đổi'}
                isPending={update.isPending}
                error={update.error}
                onSubmit={(input) =>
                  update.mutate({ shopId: shop.id, input }, { onSuccess: () => setEditing(null) })
                }
              />
            ) : (
              <Button variant="outline" size="sm" onClick={() => setEditing(shop.id)}>
                {shop.status === 'REJECTED' ? 'Sửa hồ sơ và gửi lại' : 'Chỉnh sửa hồ sơ'}
              </Button>
            ))}
        </article>
      ))}

      {shops.data && !hasPending && (
        <article className={`${panel} space-y-4`}>
          <h2 className="text-xl font-semibold">{shops.data.length ? 'Đăng ký thêm shop' : 'Thông tin shop'}</h2>
          <ShopForm
            submitLabel="Gửi hồ sơ mở shop"
            isPending={register.isPending}
            error={register.error}
            onSubmit={(input) => register.mutate(input)}
          />
        </article>
      )}
    </section>
  );
}

/** /seller/shop — UC-15 phía Seller: xem trạng thái, số sản phẩm và cập nhật thông tin các shop của mình. */
export function SellerShopManager() {
  const shops = useMyShops();
  const update = useUpdateShop();
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Shop của tôi</h1>
          <p className="mt-1 text-sm text-gray-600">Thông tin hiển thị với khách hàng trên trang sản phẩm.</p>
        </div>
        <Link href="/account/open-shop" className={primaryLink}>
          Đăng ký thêm shop
        </Link>
      </header>
      <ErrorMessage error={shops.error} />
      {shops.isPending && <p role="status">Đang tải shop…</p>}
      {shops.data?.length === 0 && (
        <EmptyState title="Bạn chưa có shop" description="Gửi hồ sơ mở shop để bắt đầu bán hàng.">
          <Link href="/account/open-shop" className={primaryLink}>
            Mở shop
          </Link>
        </EmptyState>
      )}
      {shops.data?.map((shop) => (
        <article key={shop.id} className={`${panel} space-y-4`}>
          <ShopSummary shop={shop} />
          <RejectionNote shop={shop} />
          <dl className="flex flex-wrap gap-2 text-sm">
            <div className="rounded-lg bg-gray-100 px-3 py-1.5">
              <dt className="inline text-gray-600">Tổng sản phẩm: </dt>
              <dd className="inline font-semibold">{shop.productCounts.total}</dd>
            </div>
            {(Object.keys(productStatusMeta) as (keyof typeof productStatusMeta)[]).map((status) =>
              shop.productCounts[status] ? (
                <div key={status} className="rounded-lg bg-gray-100 px-3 py-1.5">
                  <dt className="inline text-gray-600">{productStatusMeta[status].label}: </dt>
                  <dd className="inline font-semibold">{shop.productCounts[status]}</dd>
                </div>
              ) : null,
            )}
          </dl>
          <div className="flex flex-wrap gap-2">
            {shop.status === 'ACTIVE' && (
              <Link href={`/seller/products?shop=${shop.id}`} className={primaryLink}>
                Quản lý sản phẩm
              </Link>
            )}
            <Button variant="outline" onClick={() => setEditing(editing === shop.id ? null : shop.id)}>
              {editing === shop.id ? 'Đóng' : 'Cập nhật thông tin'}
            </Button>
          </div>
          {editing === shop.id && (
            <ShopForm
              shop={shop}
              submitLabel="Lưu thông tin shop"
              isPending={update.isPending}
              error={update.error}
              onSubmit={(input) => update.mutate({ shopId: shop.id, input }, { onSuccess: () => setEditing(null) })}
            />
          )}
        </article>
      ))}
    </section>
  );
}
