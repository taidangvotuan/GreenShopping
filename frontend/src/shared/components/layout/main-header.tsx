'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense } from 'react';
import { LogoutButton, useCurrentUser } from '../../../features/auth-user';
import { cartApi, cartKey } from '../../../features/cart-order/services/cart-api';
import { NotificationBell } from '../../../features/notifications/components/notification-bell';
import { canPurchase, getHomeForRoles } from '../../lib/route-permissions';
import { ShopIcon } from '../ui/shop-icon';
import { HeaderSearch, SearchForm } from './header-search';

/**
 * Header storefront (Figma Library/StoreShell):
 *  - Guest: nút "Đăng nhập" (viền) + "Đăng ký" (nền xanh), KHÔNG có giỏ hàng / đơn hàng / điểm xanh.
 *  - Customer: Giỏ hàng (n) + tên tài khoản; menu có "Đơn hàng".
 *  - Seller/Staff/Admin: không mua hàng → thay bằng lối vào bảng điều khiển.
 */
export function MainHeader() {
  const pathname = usePathname();
  const { user, isAuthenticated } = useCurrentUser();
  const isCustomer = canPurchase(user?.roles);
  const cart = useQuery({
    queryKey: cartKey,
    queryFn: cartApi.list,
    enabled: isAuthenticated && isCustomer,
  });
  const count = cart.data?.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const dashboard = user ? getHomeForRoles(user.roles) : '/';
  const navLink = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`)
      ? 'font-semibold text-primary-900'
      : 'text-gray-700 hover:text-primary-900';

  return (
    <header className="border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-5 gap-y-3 px-4 py-4 sm:px-6">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 text-xl font-semibold text-primary-900"
        >
          <ShopIcon name="brand" /> green shopping
        </Link>
        {/* useSearchParams trong HeaderSearch cần Suspense để các trang tĩnh vẫn build được */}
        <Suspense fallback={<SearchForm />}>
          <HeaderSearch />
        </Suspense>
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm sm:ml-auto sm:gap-4">
          {user ? (
            <>
              {isCustomer && (
                <Link
                  href="/cart"
                  aria-label={count > 0 ? `Giỏ hàng (${count})` : 'Giỏ hàng'}
                  className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 font-semibold hover:bg-primary-50"
                >
                  <ShopIcon name="cart" />
                  <span className="hidden sm:inline">Giỏ hàng</span>
                  {count > 0 ? ` (${count})` : ''}
                </Link>
              )}
              <NotificationBell />
              <Link
                href="/account/profile"
                aria-label={`Tài khoản của ${user.fullName}`}
                aria-current={pathname === '/account/profile' ? 'page' : undefined}
                className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-2 text-primary-900 hover:bg-primary-50"
              >
                <ShopIcon name="user" />
                <span className="hidden max-w-36 truncate sm:inline">{user.fullName}</span>
              </Link>
              <div className="hidden sm:block">
                <LogoutButton />
              </div>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center rounded-lg border border-primary-900 px-4 font-semibold text-primary-900 hover:bg-primary-50"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-11 items-center rounded-lg bg-primary-900 px-4 font-semibold text-white hover:bg-primary-800"
              >
                Đăng ký
              </Link>
            </>
          )}
        </div>
      </div>
      <nav aria-label="Mua sắm" className="border-t border-primary-100 bg-primary-50">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-sm sm:gap-x-8 sm:px-6">
          <Link href="/products" className={navLink('/products')}>
            Khám phá
          </Link>
          {isCustomer && (
            <Link href="/orders" className={navLink('/orders')}>
              Đơn hàng
            </Link>
          )}
          {/* Danh bạ cửa hàng là trang công khai (/shops/**) → hiện cho cả Guest */}
          <Link href="/shops" className={navLink('/shops')}>
            Cửa hàng
          </Link>
          <Link href="/promotions" className={navLink('/promotions')}>
            Ưu đãi
          </Link>
          {isCustomer && (
            <Link href="/account/green-coins" className={navLink('/account/green-coins')}>
              Green Coins
            </Link>
          )}
          {dashboard !== '/' && (
            <Link href={dashboard} className="text-gray-700 hover:text-primary-900">
              Bảng điều khiển
            </Link>
          )}
          {user?.roles.includes('SELLER') && (
            <Link href="/account/open-shop" className={navLink('/account/open-shop')}>
              Mở shop
            </Link>
          )}
          {user && (
            <div className="sm:hidden">
              <LogoutButton />
            </div>
          )}
        </div>
      </nav>
    </header>
  );
}
