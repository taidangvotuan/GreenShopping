'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useCurrentUser } from '../../../../features/auth-user';
import { getPrimaryRole } from '../../../../shared/lib/route-permissions';

// Số liệu tổng hợp nằm ở /admin/reports (UC-14); trang này là lối tắt theo vai trò.
export default function AdminDashboardPage() {
  const { user } = useCurrentUser();
  const isAdmin = getPrimaryRole(user?.roles ?? []) === 'ADMIN';

  const operations = [
    { href: '/admin/reports', label: 'Báo cáo & tác động xanh (CO2e)' },
    { href: '/admin/green-moderation', label: 'Kiểm duyệt thông tin xanh' },
    { href: '/admin/shops', label: 'Duyệt hồ sơ mở shop' },
    { href: '/admin/products', label: 'Gỡ / khôi phục sản phẩm vi phạm' },
    { href: '/admin/categories', label: 'Danh mục sản phẩm' },
    { href: '/admin/certifications', label: 'Loại chứng nhận xanh' },
    { href: '/admin/green-criteria', label: isAdmin ? 'Bộ tiêu chí xanh' : 'Xem bộ tiêu chí xanh' },
    { href: '/admin/green-coins', label: isAdmin ? 'Quy tắc Green Coins' : 'Xem Green Coins' },
    { href: '/admin/packaging', label: 'Bao bì & hệ số CO2e' },
    { href: '/admin/users', label: isAdmin ? 'Tài khoản & vai trò' : 'Xem tài khoản' },
  ];
  const shortcuts = isAdmin
    ? [
        ...operations,
        { href: '/admin/promotions', label: 'Quản lý ưu đãi (voucher)' },
        { href: '/admin/payments', label: 'Thanh toán & hoàn tiền' },
        { href: '/admin/shipments', label: 'Tiến độ giao hàng' },
      ]
    : [...operations, { href: '/admin/shipments', label: 'Cập nhật tiến độ giao hàng' }];

  return (
    <section className="space-y-5">
      <header>
        <span
          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold text-white ${isAdmin ? 'bg-gray-900' : 'bg-teal-700'}`}
        >
          {isAdmin ? 'ADMIN' : 'STAFF'}
        </span>
        <h1 className="mt-2 text-2xl font-bold text-primary-900">
          {isAdmin ? 'Bảng điều khiển quản trị' : 'Bảng điều khiển nhân viên vận hành'}
        </h1>
        {user && <p className="mt-1 text-sm text-gray-600">Xin chào, {user.fullName}</p>}
      </header>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shortcuts.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="flex h-full items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-5 font-semibold text-primary-900 hover:border-primary-700 hover:bg-primary-50"
            >
              {item.label}
              <ChevronRight className="size-5 shrink-0" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
