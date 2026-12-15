import Link from 'next/link';
import { LogoutButton } from './logout-button';

type AccountDestination = '/account/profile' | '/account/green-coins' | '/account/addresses' | '/account/referrals';

export function AccountNav({ current, isCustomer }: { current: AccountDestination; isCustomer: boolean }) {
  const destinations = [
    { href: '/account/profile', title: 'Thông tin cá nhân' },
    ...(isCustomer ? [
      { href: '/orders', title: 'Đơn hàng' },
      { href: '/account/addresses', title: 'Sổ địa chỉ' },
      { href: '/account/green-coins', title: 'Green Coins' },
    ] : []),
    { href: '/account/referrals', title: 'Mời bạn bè' },
  ];

  return (
    <nav
      aria-label="Tài khoản"
      className="flex flex-wrap gap-2 rounded-xl border border-gray-200 bg-white p-3 sm:flex-col"
    >
      {destinations.map(({ href, title }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? 'page' : undefined}
          className={`rounded-lg px-3 py-2 text-sm ${href === current
            ? 'bg-primary-100 font-semibold text-primary-900'
            : 'text-gray-700 hover:bg-primary-50'}`}
        >
          {title}
        </Link>
      ))}
      <LogoutButton className="sm:self-start" />
    </nav>
  );
}
