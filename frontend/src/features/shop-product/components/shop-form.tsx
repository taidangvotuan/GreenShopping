'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { useCurrentUser } from '../../auth-user';
import { productKeys } from '../hooks/use-products';
import { shopApi, shopKeys } from '../services/shop-api';
import type { Shop, ShopFields, ShopStatus } from '../types';

const statuses: Record<ShopStatus, string> = {
  ACTIVE: 'Đang hoạt động',
  PENDING: 'Chờ duyệt',
  REJECTED: 'Từ chối',
  SUSPENDED: 'Tạm ngưng',
};

export function SellerShopLink() {
  const { user } = useCurrentUser();
  return user?.roles.includes('SELLER') ? <Link href="/seller/shop">Hồ sơ shop</Link> : null;
}

export function SellerShops() {
  const { user } = useCurrentUser();
  const viewerId = user?.userId ?? '';
  const shops = useQuery({
    queryKey: shopKeys.mine(viewerId),
    queryFn: shopApi.mine,
    enabled: !!user?.roles.includes('SELLER'),
  });
  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold sm:text-3xl">Hồ sơ shop</h1>
      {shops.isPending ? (
        <p role="status" className="text-sm text-gray-600">
          Đang tải danh sách shop…
        </p>
      ) : !shops.data ? (
        <div className="space-y-3">
          <ErrorMessage error={shops.error} />
          <Button variant="outline" onClick={() => void shops.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : (
        <>
          <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
            <h2 className="text-lg font-semibold">Tạo shop</h2>
            <p className="text-sm text-gray-600">Shop sẽ xuất hiện công khai sau khi được duyệt.</p>
            <ShopForm viewerId={viewerId} />
          </section>
          <section className="space-y-3" aria-labelledby="owned-shops-title">
            <h2 id="owned-shops-title" className="text-lg font-semibold">
              Shop của tôi
            </h2>
            {shops.data.length === 0 ? (
              <EmptyState title="Bạn chưa có shop" />
            ) : (
              <ul className="space-y-3">
                {shops.data.map((shop) => (
                  <li
                    key={shop.id}
                    className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="min-w-0 break-words font-semibold">{shop.name}</h3>
                      <span className="rounded-full bg-primary-100 px-3 py-1 text-xs font-semibold text-primary-900">
                        {statuses[shop.status]}
                      </span>
                    </div>
                    {shop.status === 'REJECTED' && shop.rejectionReason && (
                      <p className="whitespace-pre-line break-words text-sm text-red-800">
                        <strong>Lý do từ chối</strong> · {shop.rejectionReason}
                      </p>
                    )}
                    {shop.status === 'ACTIVE' && (
                      <Link
                        href={`/shops/${shop.id}`}
                        className="inline-block text-sm font-semibold text-primary-900 underline"
                      >
                        Xem trang công khai
                      </Link>
                    )}
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold text-primary-900">
                        Chỉnh sửa thông tin
                      </summary>
                      <div className="pt-3">
                        <ShopForm shop={shop} viewerId={viewerId} />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  );
}

function ShopForm({ shop, viewerId }: { shop?: Shop; viewerId: string }) {
  const descriptionId = useId();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<ShopFields>();
  const name = draft?.name ?? shop?.name ?? '';
  const description = draft?.description ?? shop?.description ?? '';
  const mineKey = shopKeys.mine(viewerId);
  const save = useMutation({
    mutationFn: (fields: ShopFields) =>
      shop ? shopApi.update(shop.id, fields) : shopApi.create(fields),
    onSuccess: async (saved) => {
      await queryClient.cancelQueries({ queryKey: mineKey, exact: true });
      queryClient.setQueryData<Shop[]>(mineKey, (previous = []) =>
        shop ? previous.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...previous],
      );
      setDraft(undefined);
      toast.success(
        !shop || shop.status === 'REJECTED'
          ? 'Đã gửi hồ sơ shop để xét duyệt.'
          : 'Đã lưu thông tin shop.',
      );
      if (saved.status === 'ACTIVE') {
        void queryClient.invalidateQueries({ queryKey: shopKeys.detail(saved.id) });
        void queryClient.invalidateQueries({ queryKey: productKeys.all });
      }
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim() && !save.isPending) {
      save.mutate({ name: name.trim(), description: description.trim() });
    }
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <Input
        label="Tên shop"
        name="name"
        autoComplete="organization"
        value={name}
        onChange={(event) => setDraft({ name: event.target.value, description })}
        required
        maxLength={150}
        disabled={save.isPending}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={descriptionId} className="text-sm font-semibold text-gray-900">
          Giới thiệu shop
        </label>
        <textarea
          id={descriptionId}
          name="description"
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(event) => setDraft({ name, description: event.target.value })}
          disabled={save.isPending}
          className="w-full resize-y rounded-lg border border-gray-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-100"
        />
      </div>
      <ErrorMessage error={save.error} />
      <Button type="submit" disabled={!name.trim()} isLoading={save.isPending}>
        {shop?.status === 'REJECTED'
          ? 'Gửi lại để duyệt'
          : shop
            ? 'Lưu thay đổi'
            : 'Gửi hồ sơ để duyệt'}
      </Button>
    </form>
  );
}
