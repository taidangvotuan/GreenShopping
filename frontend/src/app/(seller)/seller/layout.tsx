import type { ReactNode } from 'react';
import Link from 'next/link';
import { LogoutButton, RoleGuard } from '../../../features/auth-user';
import { SellerShopLink } from '../../../features/shop-product';

const NAV = [
  { href: '/seller/dashboard', label: 'Tổng quan' },
  { href: '/seller/shop', label: 'Shop của tôi' },
  { href: '/seller/products', label: 'Sản phẩm' },
  { href: '/seller/certifications', label: 'Hồ sơ xanh' },
  { href: '/seller/shipments', label: 'Tiến độ giao hàng' },
];

export default function SellerLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGuard allow={['SELLER', 'ADMIN']}>
      <div className="min-h-screen bg-[#f6f7f8]">
        <header className="flex items-center justify-between border-b border-primary-100 bg-white px-6 py-3">
          <Link href="/" className="font-semibold text-primary-800">
            Green Shopping · Kênh người bán
          </Link>
          <LogoutButton />
        </header>
        <nav className="flex flex-wrap gap-4 border-b border-gray-200 bg-white px-6 py-3 text-sm font-medium text-primary-900" aria-label="Kênh người bán">
          <Link href="/seller/dashboard">Tổng quan</Link>
          <SellerShopLink />
          <Link href="/seller/shipments">Tiến độ giao hàng</Link>
        </nav>
        <main className="p-4 sm:p-6">{children}</main>
      </div>
    </RoleGuard>
  );
}
