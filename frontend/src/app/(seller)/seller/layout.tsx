'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogoutButton, RoleGuard } from '../../../features/auth-user';
import { NotificationBell } from '../../../features/notifications/components/notification-bell';

const NAV = [
  { href: '/seller/dashboard', label: 'Tổng quan' },
  { href: '/seller/shop', label: 'Shop của tôi' },
  { href: '/seller/products', label: 'Sản phẩm' },
  { href: '/seller/certifications', label: 'Hồ sơ xanh' },
  { href: '/seller/shipments', label: 'Tiến độ giao hàng' },
];

export default function SellerLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <RoleGuard allow={['SELLER', 'ADMIN']}>
      <div className="min-h-screen bg-[#f6f7f8]">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-primary-100 bg-white px-4 py-3 sm:px-6">
          <Link href="/" className="font-semibold text-primary-800">
            Green Shopping · Kênh người bán
          </Link>
          <div className="flex items-center gap-2">
            <NotificationBell />
            <LogoutButton />
          </div>
        </header>
        <nav className="flex flex-wrap gap-1 border-b border-gray-200 bg-white px-2 py-2 text-sm text-gray-700 sm:px-4" aria-label="Kênh người bán">
          {NAV.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href || pathname.startsWith(`${href}/`) ? 'page' : undefined}
              className="rounded-lg px-3 py-2 hover:bg-primary-50 aria-[current=page]:bg-primary-100 aria-[current=page]:font-semibold aria-[current=page]:text-primary-900"
            >
              {label}
            </Link>
          ))}
        </nav>
        <main className="p-4 sm:p-6">{children}</main>
      </div>
    </RoleGuard>
  );
}
