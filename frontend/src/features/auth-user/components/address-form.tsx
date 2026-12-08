'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import type { SavedAddress } from '../../cart-order/types';
import { useAddresses } from '../hooks/use-addresses';
import { useCurrentUser } from '../hooks/use-current-user';
import type { AddressInput } from '../services/address-api';
import { AccountNav } from './account-nav';

/** UC-03 — sổ địa chỉ nhận hàng: thêm, sửa, xóa, đặt mặc định (checkout tự chọn địa chỉ mặc định). */
export function AddressBook() {
  const account = useCurrentUser();
  const isCustomer = !!account.user?.roles.includes('CUSTOMER');
  const addresses = useAddresses(isCustomer);
  const [editing, setEditing] = useState<SavedAddress | 'new' | null>(null);

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <nav aria-label="Đường dẫn" className="text-sm text-gray-600">
        <Link href="/account/profile" className="hover:underline">
          Tài khoản
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Sổ địa chỉ</span>
      </nav>
      <h1 className="text-2xl font-bold sm:text-3xl">Sổ địa chỉ</h1>
      {account.isResolving ? (
        <p role="status" className="text-sm text-gray-600">Đang tải hồ sơ…</p>
      ) : !isCustomer ? (
        <p className="text-sm text-gray-600">Sổ địa chỉ dành cho tài khoản khách hàng.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start">
          <AccountNav current="/account/addresses" isCustomer />
          <div className="space-y-3">
            <ErrorMessage error={addresses.list.error ?? addresses.setDefault.error ?? addresses.remove.error} />
            {addresses.list.isPending && <p role="status">Đang tải địa chỉ…</p>}
            {addresses.list.data?.length === 0 && editing === null && (
              <p className="rounded-xl border border-dashed border-gray-300 bg-white p-5 text-sm text-gray-600">
                Chưa có địa chỉ nào. Thêm địa chỉ để thanh toán nhanh hơn.
              </p>
            )}
            <ul className="space-y-3">
              {addresses.list.data?.map((address) => (
                <li key={address.id} className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
                  {editing !== 'new' && editing?.id === address.id ? (
                    <AddressEditor
                      initial={address}
                      pending={addresses.update.isPending}
                      error={addresses.update.error}
                      onCancel={() => setEditing(null)}
                      onSubmit={(input) =>
                        addresses.update.mutate({ id: address.id, input }, { onSuccess: () => setEditing(null) })
                      }
                    />
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">
                          {address.recipientName} · {address.phone}
                          {address.isDefault && (
                            <span className="ml-2 rounded-full bg-primary-100 px-2 py-0.5 text-xs text-primary-900">
                              Mặc định
                            </span>
                          )}
                        </p>
                        <p className="text-gray-700">
                          {address.addressLine}, {address.ward}, {address.province}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {!address.isDefault && (
                          <Button
                            size="sm"
                            variant="outline"
                            isLoading={addresses.setDefault.isPending && addresses.setDefault.variables === address.id}
                            onClick={() => addresses.setDefault.mutate(address.id)}
                          >
                            Đặt mặc định
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => setEditing(address)}>
                          Sửa
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          isLoading={addresses.remove.isPending && addresses.remove.variables === address.id}
                          onClick={() => {
                            if (window.confirm('Xóa địa chỉ này?')) addresses.remove.mutate(address.id);
                          }}
                        >
                          Xóa
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {editing === 'new' ? (
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <AddressEditor
                  initial={{ recipientName: account.user?.fullName ?? '', phone: account.user?.phone ?? '' }}
                  pending={addresses.create.isPending}
                  error={addresses.create.error}
                  allowDefault
                  onCancel={() => setEditing(null)}
                  onSubmit={(input) => addresses.create.mutate(input, { onSuccess: () => setEditing(null) })}
                />
              </div>
            ) : (
              <Button variant="outline" onClick={() => setEditing('new')}>
                Thêm địa chỉ
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function AddressEditor({
  initial,
  pending,
  error,
  allowDefault,
  onCancel,
  onSubmit,
}: {
  initial: Partial<SavedAddress>;
  pending: boolean;
  error: unknown;
  allowDefault?: boolean;
  onCancel: () => void;
  onSubmit: (input: AddressInput) => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (key: string) => String(form.get(key) ?? '').trim();
    onSubmit({
      recipientName: field('recipientName'),
      phone: field('phone'),
      province: field('province'),
      ward: field('ward'),
      addressLine: field('addressLine'),
      ...(allowDefault ? { isDefault: form.get('isDefault') === 'on' } : {}),
    });
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input required name="recipientName" label="Người nhận" minLength={2} maxLength={150} defaultValue={initial.recipientName} />
        <Input
          required
          name="phone"
          label="Số điện thoại"
          type="tel"
          pattern={'0[0-9]{9}|\\+84[0-9]{9}'}
          defaultValue={initial.phone}
        />
        <Input required name="province" label="Tỉnh / Thành phố" maxLength={100} defaultValue={initial.province} />
        <Input required name="ward" label="Phường / Xã" maxLength={100} defaultValue={initial.ward} />
        <div className="sm:col-span-2">
          <Input
            required
            name="addressLine"
            label="Số nhà, tên đường"
            minLength={2}
            maxLength={255}
            defaultValue={initial.addressLine}
          />
        </div>
      </div>
      {allowDefault && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isDefault" className="size-4 accent-primary-800" /> Đặt làm địa chỉ mặc định
        </label>
      )}
      <ErrorMessage error={error} />
      <div className="flex gap-2">
        <Button type="submit" isLoading={pending}>
          Lưu địa chỉ
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Hủy
        </Button>
      </div>
    </form>
  );
}
