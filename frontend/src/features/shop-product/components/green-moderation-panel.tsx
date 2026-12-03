'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { useCurrentUser } from '../../auth-user';
import { productKeys } from '../hooks/use-products';
import { certificationApi, certificationKeys } from '../services/certification-api';
import type { CertificationRecord } from '../types';
import { CertificationDocument } from './certification-document';

const dateFormatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'UTC' });

export function GreenModerationPanel() {
  const { user } = useCurrentUser();
  const viewerId = user?.userId ?? '';
  const reviewKey = certificationKeys.review(viewerId);
  const pending = useQuery({
    queryKey: reviewKey,
    queryFn: certificationApi.listReview,
    enabled: !!user?.roles.some((role) => role === 'ADMIN' || role === 'STAFF'),
  });

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <h1 className="text-2xl font-bold sm:text-3xl">Duyệt chứng nhận xanh</h1>
      {pending.isPending ? (
        <p role="status" className="text-sm text-gray-600">
          Đang tải chứng nhận chờ duyệt…
        </p>
      ) : pending.isError ? (
        <div className="space-y-3">
          <ErrorMessage error={pending.error} />
          <Button variant="outline" onClick={() => void pending.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : pending.data.length === 0 ? (
        <EmptyState title="Không có chứng nhận chờ duyệt" />
      ) : (
        <ul className="space-y-3">
          {pending.data.map((record) => (
            <li key={record.id}>
              <CertificationReview record={record} reviewKey={reviewKey} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CertificationReview({
  record,
  reviewKey,
}: {
  record: CertificationRecord;
  reviewKey: ReturnType<typeof certificationKeys.review>;
}) {
  const noteId = useId();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const review = useMutation({
    mutationFn: (decision: Parameters<typeof certificationApi.review>[1]) =>
      certificationApi.review(record.id, decision),
    onError: (error) => {
      if (!isAxiosError(error) || ![404, 409].includes(error.response?.status ?? 0)) return;
      toast.error('Chứng nhận đã thay đổi. Đang tải lại danh sách.');
      void queryClient.invalidateQueries({ queryKey: reviewKey, exact: true });
    },
    onSuccess: async (_result, decision) => {
      await queryClient.cancelQueries({ queryKey: reviewKey, exact: true });
      queryClient.setQueryData<CertificationRecord[]>(reviewKey, (records) =>
        records?.filter((item) => item.id !== record.id),
      );
      void queryClient.invalidateQueries({ queryKey: certificationKeys.all });
      void queryClient.invalidateQueries({ queryKey: productKeys.all });
      toast.success(decision.status === 'APPROVED' ? 'Đã duyệt chứng nhận.' : 'Đã từ chối chứng nhận.');
    },
  });

  function reject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = note.trim();
    if (reason && !review.isPending) review.mutate({ status: 'REJECTED', note: reason });
  }

  return (
    <article className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
      <div>
        <h2 className="break-words text-lg font-semibold">{record.name}</h2>
        <p className="break-words text-sm text-gray-600">{record.productName} · {record.shopName}</p>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-gray-600">Đơn vị cấp</dt>
          <dd className="break-words font-medium">{record.issuer}</dd>
        </div>
        <div>
          <dt className="text-gray-600">Số chứng nhận</dt>
          <dd className="break-words font-medium">{record.certificateNumber}</dd>
        </div>
        <div>
          <dt className="text-gray-600">Ngày cấp</dt>
          <dd className="font-medium">
            <time dateTime={record.issuedAt}>{dateFormatter.format(new Date(record.issuedAt))}</time>
          </dd>
        </div>
        <div>
          <dt className="text-gray-600">Ngày hết hạn</dt>
          <dd className="font-medium">
            <time dateTime={record.expiresAt}>{dateFormatter.format(new Date(record.expiresAt))}</time>
          </dd>
        </div>
      </dl>
      <CertificationDocument record={record} />
      <ErrorMessage error={review.error} />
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
            <Button type="submit" variant="danger" disabled={!note.trim()} isLoading={review.isPending}>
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
          <Button onClick={() => review.mutate({ status: 'APPROVED' })} isLoading={review.isPending}>
            Duyệt chứng nhận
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
