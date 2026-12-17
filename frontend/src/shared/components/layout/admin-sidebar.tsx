'use client';

import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useCurrentUser } from '../../../features/auth-user';

export function AdminSidebar() {
  const { user } = useCurrentUser();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const entries = [
    { href: '/admin/dashboard', label: 'Tổng quan' },
    { href: '/admin/reports', label: 'Báo cáo & tác động xanh' },
    { href: '/admin/shops', label: 'Duyệt hồ sơ shop' },
    { href: '/admin/green-moderation', label: 'Kiểm duyệt xanh' },
    { href: '/admin/orders', label: 'Tra cứu đơn hàng' },
    { href: '/admin/shipments', label: 'Tiến độ giao hàng' },
    { href: '/admin/green-coins', label: 'Green Coins' },
    { href: '/admin/packaging', label: 'Bao bì & hệ số CO2e' },
    { href: '/admin/users', label: 'Tài khoản' },
    ...(user?.roles.includes('ADMIN')
      ? [
          { href: '/admin/promotions', label: 'Quản lý ưu đãi' },
          { href: '/admin/payments', label: 'Thanh toán & hoàn tiền' },
        ]
      : []),
  ];

  return (
    <nav
      aria-label="Quản trị"
      className="border-b border-gray-200 bg-white p-3 lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls="admin-navigation"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between rounded-lg bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-900 lg:hidden"
      >
        Menu quản trị <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} />
      </button>
      <div id="admin-navigation" className={`${open ? 'grid' : 'hidden'} gap-1 sm:grid-cols-2 lg:grid lg:grid-cols-1`}>
        {entries.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            onClick={() => setOpen(false)}
            aria-current={pathname === href || pathname.startsWith(`${href}/`) ? 'page' : undefined}
            className="rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-primary-50 aria-[current=page]:bg-primary-100 aria-[current=page]:font-semibold aria-[current=page]:text-primary-900"
          >
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
