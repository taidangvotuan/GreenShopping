'use client';

import { useQuery } from '@tanstack/react-query';
import { Copy, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Pagination } from '../../../shared/components/ui/pagination';
import { useCurrentUser } from '../hooks/use-current-user';
import { userApi } from '../services/user-api';
import { AccountNav } from './account-nav';

const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

async function copyInvitation(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success('Đã sao chép.');
  } catch {
    toast.error('Hãy chọn nội dung và sao chép thủ công.');
  }
}

export function ReferralPanel() {
  const { user, isAuthenticated } = useCurrentUser();
  const [page, setPage] = useState(1);
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['referrals', user?.userId, page],
    queryFn: () => userApi.referrals(page),
    enabled: isAuthenticated,
  });
  const inviteLink = data && typeof window !== 'undefined'
    ? `${window.location.origin}/register?ref=${encodeURIComponent(data.referralCode)}`
    : '';

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <nav aria-label="Đường dẫn" className="text-sm text-gray-600">
        <Link href="/account/profile" className="hover:underline">Tài khoản</Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Mời bạn bè</span>
      </nav>
      <h1 className="text-2xl font-bold sm:text-3xl">Mời bạn bè</h1>
      <div className="grid items-start gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <AccountNav current="/account/referrals" isCustomer={!!user?.roles.includes('CUSTOMER')} />
        <div className="space-y-4">
          {isPending && <p role="status">Đang tải lời mời…</p>}
          {error && (
            <>
              <ErrorMessage error={error} />
              <Button variant="outline" onClick={() => void refetch()}>Thử lại</Button>
            </>
          )}
          {data && (
            <>
              <section className="space-y-4 rounded-xl border border-primary-100 bg-primary-50 p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-primary-900">Mã mời của bạn</h2>
                    <p className="mt-1 select-all font-mono text-xl font-bold tracking-wide text-primary-900 sm:text-2xl">
                      {data.referralCode}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => void copyInvitation(data.referralCode)}>
                    <Copy className="size-4" aria-hidden /> Sao chép mã
                  </Button>
                </div>
                <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                  <p className="min-w-0 flex-1 select-all break-all rounded-lg border border-gray-200 bg-white p-3 text-sm">
                    {inviteLink}
                  </p>
                  <Button size="sm" onClick={() => void copyInvitation(inviteLink)}>
                    <Copy className="size-4" aria-hidden /> Sao chép liên kết
                  </Button>
                </div>
                <p className="text-sm leading-6 text-gray-700">
                  Gửi mã hoặc liên kết để bạn bè đăng ký. Mỗi người được tính một lượt mời hợp lệ khi nhận
                  đơn hàng đầu tiên. Bạn có thể dùng voucher khi đạt đủ số lượt mời theo yêu cầu.{' '}
                  <Link href="/promotions" className="font-semibold text-primary-900 underline">Xem voucher</Link>
                </p>
              </section>
              <section className="rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <Users className="size-5 text-primary-900" aria-hidden /> Bạn bè đã đăng ký
                </h2>
                {data.meta.total === 0 ? (
                  <p className="mt-3 text-sm text-gray-600">Chưa có ai đăng ký bằng mã mời của bạn.</p>
                ) : (
                  <>
                    <p className="my-2 text-sm text-gray-600">
                      {data.qualifiedCount} lượt hợp lệ · {data.meta.total - data.qualifiedCount} lượt đang chờ
                    </p>
                    <ul className="divide-y divide-gray-100">
                      {data.items.map((item) => (
                        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                          <div className="min-w-0">
                            <p className="break-words font-medium">{item.inviteeName}</p>
                            <p className="mt-1 text-xs text-gray-600">
                              Đăng ký {dateFormat.format(new Date(item.createdAt))}
                              {item.qualifiedAt && ` · Đạt điều kiện ${dateFormat.format(new Date(item.qualifiedAt))}`}
                            </p>
                          </div>
                          {item.status === 'QUALIFIED' ? (
                            <span className="rounded-full bg-primary-100 px-3 py-1 font-medium text-primary-900">Hợp lệ</span>
                          ) : (
                            <span className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-900">Chờ nhận hàng</span>
                          )}
                        </li>
                      ))}
                    </ul>
                    <Pagination page={page} total={data.meta.total} pageSize={data.meta.limit} onChange={setPage} />
                  </>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
