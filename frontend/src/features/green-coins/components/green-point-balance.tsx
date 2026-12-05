'use client';

import { useQuery } from '@tanstack/react-query';
import { Coins } from 'lucide-react';
import Link from 'next/link';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { AccountNav } from '../../auth-user/components/account-nav';
import { useCurrentUser } from '../../auth-user/hooks/use-current-user';
import { greenPointApi } from '../services/green-point-api';

const pointFormatter = new Intl.NumberFormat('vi-VN');

export function GreenPointBalance() {
  const account = useCurrentUser();
  const canViewBalance = account.isAuthenticated && account.user?.roles.includes('CUSTOMER');
  const balance = useQuery({
    queryKey: ['green-coins', 'balance', account.user?.userId],
    queryFn: greenPointApi.balance,
    enabled: canViewBalance === true,
    retry: false,
  });

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <nav aria-label="Đường dẫn" className="text-sm text-gray-600">
        <Link href="/account/profile" className="hover:underline">Tài khoản</Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Green Coins</span>
      </nav>
      <h1 className="text-2xl font-bold sm:text-3xl">Green Coins</h1>
      {account.isResolving ? (
        <p role="status" className="text-sm text-gray-600">Đang tải hồ sơ…</p>
      ) : canViewBalance ? (
        <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start">
          <AccountNav current="/account/green-coins" isCustomer />
          <div className="space-y-3 rounded-xl border border-primary-100 bg-primary-50 p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-semibold text-primary-900">
              <Coins className="size-5" aria-hidden /> Số dư Điểm xanh
            </h2>
            {balance.isPending ? (
              <p role="status" className="text-sm text-gray-600">Đang tải số dư…</p>
            ) : balance.data ? (
              <>
                <p className="text-3xl font-bold tabular-nums text-primary-900">
                  {pointFormatter.format(BigInt(balance.data.balance))}{' '}
                  <span className="text-base font-medium">điểm</span>
                </p>
                <p className="text-sm text-gray-700">Bạn có thể dùng Điểm xanh khi thanh toán đơn hàng.</p>
              </>
            ) : (
              <>
                <ErrorMessage error={balance.error} />
                <Button variant="outline" onClick={() => void balance.refetch()}>Thử lại</Button>
              </>
            )}
          </div>
        </div>
      ) : account.error ? (
        <div className="space-y-3">
          <ErrorMessage error={account.error} />
          <Button variant="outline" onClick={() => void account.refetch()}>Thử lại</Button>
        </div>
      ) : account.isAuthenticated ? (
        <p className="text-sm text-gray-600">Green Coins dành cho tài khoản khách hàng.</p>
      ) : (
        <Link href="/login?redirect=%2Faccount%2Fgreen-coins" className="text-sm font-semibold text-primary-900 underline">
          Đăng nhập để xem số dư
        </Link>
      )}
    </section>
  );
}
