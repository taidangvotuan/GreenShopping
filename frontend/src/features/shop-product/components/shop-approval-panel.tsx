'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { SearchInput } from '../../../shared/components/ui/search-input';
import { getApiErrorMessage } from '../../../shared/lib/api-client';
import { matchesSearch } from '../../../shared/utils/search.util';
import { useCurrentUser } from '../../auth-user';
import { shopApi, shopKeys } from '../services/shop-api';
import type { Shop } from '../types';

export function ShopApprovalPanel() {
  const { user } = useCurrentUser();
  const viewerId = user?.userId ?? '';
  const pending = useQuery({
    queryKey: shopKeys.pending(viewerId),
    queryFn: shopApi.pending,
    enabled: !!user?.roles.some((role) => role === 'ADMIN' || role === 'STAFF'),
  });

  const [search, setSearch] = useState('');
  const shops = pending.data?.filter((shop) => matchesSearch(search, shop.name, shop.description));

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <h1 className="text-2xl font-bold sm:text-3xl">Duyệt hồ sơ shop</h1>
      {pending.isPending ? (
        <p role="status" className="text-sm text-gray-600">
          Đang tải hồ sơ chờ duyệt…
        </p>
      ) : !pending.data ? (
        <div className="space-y-3">
          <ErrorMessage error={pending.error} />
          <Button variant="outline" onClick={() => void pending.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : pending.data.length === 0 ? (
        <EmptyState title="Không có hồ sơ shop chờ duyệt" />
      ) : (
        <>
          <SearchInput
            label="Tìm hồ sơ shop"
            placeholder="Tên shop hoặc nội dung giới thiệu"
            value={search}
            onSearch={setSearch}
          />
          {shops?.length === 0 && (
            <EmptyState title="Không tìm thấy hồ sơ phù hợp" description="Kiểm tra lại tên shop." />
          )}
          <ul className="space-y-3">
            {shops?.map((shop) => (
              <li key={shop.id}>
                <ShopReview shop={shop} viewerId={viewerId} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ShopReview({ shop, viewerId }: { shop: Shop; viewerId: string }) {
  const noteId = useId();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const pendingKey = shopKeys.pending(viewerId);
  const review = useMutation({
    mutationFn: (status: 'ACTIVE' | 'REJECTED') =>
      shopApi.review(shop.id, {
        status,
        expectedName: shop.name,
        expectedDescription: shop.description,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onError: async (error) => {
      if (!isAxiosError(error) || error.response?.status !== 409) return;
      setRejecting(false);
      setNote('');
      toast.error(getApiErrorMessage(error));
      await queryClient.invalidateQueries({ queryKey: pendingKey, exact: true });
    },
    onSuccess: async (saved) => {
      await queryClient.cancelQueries({ queryKey: pendingKey, exact: true });
      queryClient.setQueryData<Shop[]>(pendingKey, (previous) =>
        previous?.filter((item) => item.id !== saved.id),
      );
      void queryClient.invalidateQueries({ queryKey: pendingKey });
      void queryClient.invalidateQueries({ queryKey: shopKeys.detail(saved.id) });
      void queryClient.invalidateQueries({ queryKey: shopKeys.owned });
      toast.success(saved.status === 'ACTIVE' ? 'Đã duyệt hồ sơ shop.' : 'Đã từ chối hồ sơ shop.');
    },
  });

  function reject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (note.trim() && !review.isPending) review.mutate('REJECTED');
  }

  return (
    <article className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
      <div className="space-y-2">
        <h2 className="break-words text-lg font-semibold">{shop.name}</h2>
        <p className="whitespace-pre-line break-words text-sm text-gray-700">
          {shop.description || 'Shop chưa có nội dung giới thiệu.'}
        </p>
      </div>
      {!(isAxiosError(review.error) && review.error.response?.status === 409) && (
        <ErrorMessage error={review.error} />
      )}
      {rejecting ? (
        <form onSubmit={reject} className="space-y-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={noteId} className="text-sm font-semibold text-gray-900">
              Lý do từ chối
            </label>
            <textarea
              id={noteId}
              name="note"
              rows={3}
              required
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={review.isPending}
              className="w-full resize-y rounded-lg border border-gray-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-100"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="danger"
              disabled={!note.trim()}
              isLoading={review.isPending}
            >
              Xác nhận từ chối
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setRejecting(false);
                setNote('');
                review.reset();
              }}
              disabled={review.isPending}
            >
              Hủy
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => review.mutate('ACTIVE')} isLoading={review.isPending}>
            Duyệt shop
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setRejecting(true);
              review.reset();
            }}
            disabled={review.isPending}
          >
            Từ chối
          </Button>
        </div>
      )}
    </article>
  );
}
