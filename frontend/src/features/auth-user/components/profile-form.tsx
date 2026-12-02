'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { ShopIcon } from '../../../shared/components/ui/shop-icon';
import { currentUserQueryKey, useCurrentUser } from '../hooks/use-current-user';
import { userApi } from '../services/user-api';
import type { AuthUser } from '../types';
import { LogoutButton } from './logout-button';

export function AccountProfile() {
  const { user, isResolving, error, refetch } = useCurrentUser();

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <nav aria-label="Đường dẫn" className="text-sm text-gray-600">
        <Link href="/" className="hover:underline">
          Trang chủ
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Tài khoản</span>
      </nav>
      <h1 className="text-2xl font-bold sm:text-3xl">Tài khoản của tôi</h1>
      {isResolving ? (
        <p role="status" className="text-sm text-gray-600">
          Đang tải hồ sơ…
        </p>
      ) : user ? (
        <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start">
          <nav
            aria-label="Tài khoản"
            className="flex flex-wrap gap-2 rounded-xl border border-gray-200 bg-white p-3 sm:flex-col"
          >
            <Link
              href="/account/profile"
              aria-current="page"
              className="rounded-lg bg-primary-100 px-3 py-2 text-sm font-semibold text-primary-900"
            >
              Thông tin cá nhân
            </Link>
            {user.roles.includes('CUSTOMER') && (
              <Link
                href="/orders"
                className="rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-primary-50"
              >
                Đơn hàng
              </Link>
            )}
            <LogoutButton className="sm:self-start" />
          </nav>
          <ProfileForm key={user.userId} user={user} />
        </div>
      ) : error ? (
        <div className="space-y-3">
          <ErrorMessage error={error} />
          <Button variant="outline" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : (
        <Link
          href="/login?redirect=%2Faccount%2Fprofile"
          className="text-sm font-semibold text-primary-900 underline"
        >
          Đăng nhập để xem hồ sơ
        </Link>
      )}
    </section>
  );
}

function ProfileForm({ user }: { user: AuthUser }) {
  const queryClient = useQueryClient();
  const [draftName, setDraftName] = useState<string>();
  const fullName = draftName ?? user.fullName;
  const normalizedName = fullName.trim().replace(/\s+/g, ' ');
  const canSave = normalizedName.length > 0 && normalizedName !== user.fullName;
  const update = useMutation({
    mutationFn: userApi.updateProfile,
    onSuccess: async (profile) => {
      if (queryClient.getQueryData<AuthUser>(currentUserQueryKey)?.userId !== profile.userId)
        return;
      await queryClient.cancelQueries({ queryKey: currentUserQueryKey, exact: true });
      queryClient.setQueryData<AuthUser>(currentUserQueryKey, (current) =>
        current?.userId === profile.userId ? profile : current,
      );
      setDraftName(undefined);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSave && !update.isPending) update.mutate(normalizedName);
  }

  function reset() {
    setDraftName(undefined);
    update.reset();
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-5 rounded-xl border border-gray-200 bg-white p-4 sm:p-6"
    >
      <div className="flex items-center gap-3">
        <span
          className="grid size-11 place-items-center rounded-full bg-primary-100"
          aria-hidden="true"
        >
          <ShopIcon name="user" />
        </span>
        <h2 className="text-lg font-semibold">Thông tin cá nhân</h2>
      </div>
      <Input
        label="Họ và tên"
        name="fullName"
        autoComplete="name"
        maxLength={150}
        required
        disabled={update.isPending}
        value={fullName}
        onChange={(event) => {
          setDraftName(event.target.value);
          if (update.isSuccess || update.isError) update.reset();
        }}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Email" value={user.email} readOnly className="bg-gray-50" />
        <Input
          label="Số điện thoại"
          value={user.phone ?? ''}
          placeholder="Chưa cập nhật"
          readOnly
          className="bg-gray-50"
        />
      </div>
      <ErrorMessage error={update.error} />
      {update.isSuccess && (
        <p role="status" className="text-sm text-primary-800">
          Đã lưu thông tin cá nhân.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!canSave} isLoading={update.isPending}>
          Lưu thay đổi
        </Button>
        <Button
          variant="outline"
          onClick={reset}
          disabled={draftName === undefined || update.isPending}
        >
          Hủy
        </Button>
      </div>
    </form>
  );
}
