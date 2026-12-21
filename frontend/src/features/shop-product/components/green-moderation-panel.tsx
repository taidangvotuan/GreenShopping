'use client';

import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Pagination } from '../../../shared/components/ui/pagination';
import { SearchInput } from '../../../shared/components/ui/search-input';
import { useDebounce } from '../../../shared/hooks/use-debounce';
import { formatVnd } from '../../../shared/utils/currency.util';
import { dateTime, panel } from '../../cart-order/components/checkout-summary';
import {
  useCompleteReview,
  useModerationDossier,
  useModerationQueue,
  useProductModeration,
  useReviewGreenItem,
} from '../hooks/use-moderation';
import { CertificationRecords, ClaimRecords, EvidenceRecords, type DossierActions } from './certification-list';
import { MetaBadge, productStatusMeta } from './green-status';
import { EvaluationHistory, GreenScorePreviewCard } from './green-score-preview';
import { ReasonForm } from './reason-form';

/** /admin/green-moderation — UC-09: hàng đợi kiểm duyệt (sản phẩm chờ duyệt hoặc có hồ sơ xanh bổ sung). */
export function GreenModerationQueue() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim());
  const query = useModerationQueue(page, debounced);
  const { sweep } = useProductModeration();
  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Kiểm duyệt thông tin xanh</h1>
          <p className="mt-1 text-sm text-gray-600">
            Chấm điểm từng tiêu chí khi duyệt minh chứng xanh. Hệ thống tính Green Score theo trọng số khi các hồ sơ đã
            được xử lý.
          </p>
        </div>
        <Button variant="outline" isLoading={sweep.isPending} onClick={() => sweep.mutate()}>
          Quét hồ sơ hết hạn ngay
        </Button>
      </header>
      <div className="max-w-xl">
        <SearchInput
          label="Tìm hồ sơ chờ duyệt"
          placeholder="Tên sản phẩm hoặc tên shop"
          value={search}
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      </div>
      <ErrorMessage error={query.error ?? sweep.error} />
      {query.isPending && <p role="status">Đang tải hàng đợi…</p>}
      {query.data?.items.length === 0 &&
        (debounced ? (
          <EmptyState title="Không tìm thấy hồ sơ phù hợp" description="Kiểm tra lại tên sản phẩm hoặc tên shop." />
        ) : (
          <EmptyState title="Hàng đợi trống" description="Không có hồ sơ xanh nào chờ duyệt." />
        ))}
      {!!query.data?.items.length && (
        <ul className="space-y-2">
          {query.data.items.map((item) => {
            const pending = item.pending.certifications + item.pending.evidences + item.pending.claims;
            return (
              <li key={item.id} className={`${panel} flex flex-wrap items-center gap-4`}>
                {item.imageUrl && <img src={item.imageUrl} alt="" className="size-14 rounded object-cover" />}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {item.name} <MetaBadge meta={productStatusMeta[item.status]} />
                  </p>
                  <p className="text-sm text-gray-600">
                    {item.shop.name} · {item.pending.certifications} chứng nhận, {item.pending.evidences} minh chứng,{' '}
                    {item.pending.claims} tuyên bố chờ duyệt · tạo {dateTime(item.createdAt)}
                  </p>
                  {item.suspendedReason && <p className="text-sm text-red-800">Từng bị tạm gỡ: {item.suspendedReason}</p>}
                </div>
                <Link
                  href={`/admin/green-moderation/${item.id}`}
                  className="inline-flex min-h-10 items-center rounded-lg bg-primary-900 px-4 text-sm font-semibold text-white hover:bg-primary-800"
                >
                  {pending ? `Duyệt ${pending} hồ sơ` : 'Hoàn tất duyệt'}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {query.data && (
        <Pagination page={page} pageSize={query.data.meta.limit} total={query.data.meta.total} onChange={setPage} />
      )}
    </section>
  );
}

/** /admin/green-moderation/[productId] — UC-09: hồ sơ xanh đầy đủ, duyệt từng mục, hoàn tất lượt, tạm gỡ (UC-22). */
export function GreenModerationDossier({ productId }: { productId: string }) {
  const query = useModerationDossier(productId);
  const review = useReviewGreenItem();
  const complete = useCompleteReview();
  const { suspend } = useProductModeration();
  const [suspending, setSuspending] = useState(false);

  if (query.isPending) return <p role="status">Đang tải hồ sơ…</p>;
  if (query.isError) return <ErrorMessage error={query.error} />;
  const { product, shop, pending } = query.data;
  const reviewable = ['PENDING_REVIEW', 'ACTIVE', 'HIDDEN'].includes(product.status);
  const actions: DossierActions = {
    mode: reviewable ? 'staff' : 'readonly',
    pendingId: review.isPending ? review.variables?.id : null,
    onReview: (target, id, decision, reviewNote, score) => review.mutate({ target, id, decision, reviewNote, score }),
  };

  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <header className="space-y-1">
        <Link href="/admin/green-moderation" className="text-sm text-primary-900 hover:underline">
          ← Hàng đợi kiểm duyệt
        </Link>
        <h1 className="flex flex-wrap items-center gap-2 text-3xl font-bold">
          {product.name} <MetaBadge meta={productStatusMeta[product.status]} />
        </h1>
        <p className="text-sm text-gray-600">
          {shop.name} · Chủ shop {shop.owner.fullName} ({shop.owner.email}) · {formatVnd(product.price)} ·{' '}
          {product.category?.name ?? 'Chưa phân loại'}
        </p>
      </header>
      {product.suspendedReason && (
        <p role="note" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
          {product.status === 'SUSPENDED' ? 'Đang bị tạm gỡ: ' : 'Lý do tạm gỡ trước đó (Seller đã gửi duyệt lại): '}
          {product.suspendedReason}
        </p>
      )}
      {!reviewable && (
        <p className="rounded-lg bg-gray-100 p-3 text-sm text-gray-700">
          Sản phẩm {productStatusMeta[product.status].label.toLowerCase()} — chưa thể kiểm duyệt hồ sơ cho tới khi Seller
          gửi duyệt.
        </p>
      )}
      <ErrorMessage error={review.error ?? complete.error ?? suspend.error} />

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className={`${panel} space-y-3`}>
            <h2 className="text-lg font-semibold">Chứng nhận ({query.data.certifications.length})</h2>
            <CertificationRecords items={query.data.certifications} actions={actions} />
          </section>
          <section className={`${panel} space-y-3`}>
            <h2 className="text-lg font-semibold">Minh chứng theo tiêu chí ({query.data.evidences.length})</h2>
            <EvidenceRecords
              items={query.data.evidences}
              actions={actions}
              weights={new Map(query.data.preview.current.details.map(({ code, weight }) => [code, weight]))}
            />
          </section>
          <section className={`${panel} space-y-3`}>
            <h2 className="text-lg font-semibold">Tuyên bố xanh ({query.data.claims.length})</h2>
            <ClaimRecords items={query.data.claims} actions={actions} />
          </section>
        </div>
        <div className="space-y-5">
          <section className={`${panel} space-y-3`}>
            <h2 className="text-lg font-semibold">Lượt duyệt</h2>
            <p className="text-sm text-gray-700">
              {pending.total
                ? `Còn ${pending.total} hồ sơ chờ duyệt. Lượt duyệt tự hoàn tất khi duyệt xong hồ sơ cuối cùng.`
                : 'Không còn hồ sơ chờ duyệt.'}
            </p>
            {reviewable && pending.total === 0 && (
              <Button isLoading={complete.isPending} onClick={() => complete.mutate(productId)}>
                {product.status === 'PENDING_REVIEW' ? 'Hoàn tất duyệt và mở bán' : 'Tính lại Green Score'}
              </Button>
            )}
            {product.status !== 'SUSPENDED' && product.status !== 'DRAFT' && (
              <div className="border-t border-gray-100 pt-3">
                {suspending ? (
                  <ReasonForm
                    label="Lý do tạm gỡ (Seller sẽ thấy)"
                    submitLabel="Tạm gỡ sản phẩm"
                    isPending={suspend.isPending}
                    onCancel={() => setSuspending(false)}
                    onSubmit={(reason) =>
                      suspend.mutate({ productId, reason }, { onSuccess: () => setSuspending(false) })
                    }
                  />
                ) : (
                  <Button variant="danger" onClick={() => setSuspending(true)}>
                    Tạm gỡ sản phẩm vi phạm
                  </Button>
                )}
              </div>
            )}
          </section>
          <GreenScorePreviewCard preview={query.data.preview} />
          <EvaluationHistory evaluations={query.data.evaluations} />
        </div>
      </div>
    </section>
  );
}
