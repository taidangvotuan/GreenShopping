'use client';

import { CheckCircle2, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { formatVnd } from '../../../shared/utils/currency.util';
import { panel, primaryLink, secondaryLink } from '../../cart-order/components/checkout-summary';
import { useCreateProduct, useSellerProduct, useSellerProductActions } from '../hooks/use-seller-products';
import type { ClaimRecord, ProductDossier } from '../types';
import { CertificationRecords, ClaimRecords, EvidenceRecords, type DossierTarget } from './certification-list';
import { CertificationSubmitForm, ClaimSubmitForm, EvidenceSubmitForm } from './certification-submit-form';
import { evaluationMeta, MetaBadge, productStatusMeta } from './green-status';
import { EvaluationHistory, GreenScorePreviewCard } from './green-score-preview';
import { ProductForm } from './product-form';

/** /seller/products/create — tạo sản phẩm DRAFT trong shop đã chọn rồi chuyển sang màn quản lý sản phẩm. */
export function SellerProductCreate({ shopId }: { shopId?: string }) {
  const router = useRouter();
  const create = useCreateProduct(shopId ?? '');
  if (!shopId) {
    return (
      <p className="text-sm text-gray-700">
        Chưa chọn shop. <Link href="/seller/products" className="underline">Quay lại danh sách sản phẩm</Link>.
      </p>
    );
  }
  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <header>
        <Link href={`/seller/products?shop=${shopId}`} className="text-sm text-primary-900 hover:underline">
          ← Danh sách sản phẩm
        </Link>
        <h1 className="mt-2 text-3xl font-bold">Thêm sản phẩm</h1>
        <p className="mt-1 text-sm text-gray-600">
          Sản phẩm được lưu ở trạng thái nháp. Bước tiếp theo: khai báo chứng nhận, minh chứng theo tiêu chí xanh rồi gửi
          duyệt.
        </p>
      </header>
      <div className={panel}>
        <ProductForm
          submitLabel="Tạo sản phẩm nháp"
          isPending={create.isPending}
          error={create.error}
          onSubmit={(input) =>
            create.mutate(input, { onSuccess: (product) => router.push(`/seller/products/${product.id}`) })
          }
        />
      </div>
    </section>
  );
}

function StatusPanel({ dossier }: { dossier: ProductDossier }) {
  const router = useRouter();
  const { product } = dossier;
  const actions = useSellerProductActions(product.id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const canToggle = product.status === 'ACTIVE' || product.status === 'HIDDEN';
  const canSubmit = product.status === 'DRAFT' || product.status === 'SUSPENDED';
  const error = actions.submit.error ?? actions.visibility.error ?? actions.remove.error;
  const missingRequired = dossier.preview.projected.missingRequired;
  // Điều kiện backend kiểm khi gửi duyệt (seller-products.service.ts) — hiện trước để Seller biết còn thiếu gì
  const checklist = [
    {
      ok: Boolean(product.categoryId),
      label: 'Đã chọn danh mục',
      fix: 'Chọn ở mục "Thông tin sản phẩm" → Danh mục, rồi bấm "Lưu thay đổi".',
    },
    { ok: product.images.length > 0, label: 'Có ít nhất 1 ảnh sản phẩm', fix: 'Thêm ảnh ở mục "Thông tin sản phẩm".' },
    {
      ok: missingRequired.length === 0,
      label: 'Có minh chứng cho mọi tiêu chí bắt buộc',
      fix: `Còn thiếu: ${missingRequired.map((item) => item.name).join(', ')}.`,
    },
  ];
  const ready = checklist.every((item) => item.ok);

  return (
    <section className={`${panel} space-y-3`} aria-labelledby="product-status-title">
      <h2 id="product-status-title" className="text-lg font-semibold">
        Trạng thái
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <MetaBadge meta={productStatusMeta[product.status]} />
        {product.greenEvaluationStatus && <MetaBadge meta={evaluationMeta[product.greenEvaluationStatus]} />}
        {product.greenScore !== null && <span className="text-sm font-semibold">Green Score {product.greenScore}/100</span>}
      </div>
      {product.status === 'SUSPENDED' && product.suspendedReason && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
          <b>Sản phẩm bị tạm gỡ:</b> {product.suspendedReason}. Hãy chỉnh sửa, bổ sung hồ sơ rồi gửi duyệt lại.
        </p>
      )}
      {product.status === 'PENDING_REVIEW' && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Đang chờ kiểm duyệt ({dossier.pending.total} hồ sơ). Thông tin sản phẩm tạm khóa chỉnh sửa trong lúc duyệt.
          {product.suspendedReason && ` Lý do tạm gỡ trước đó: ${product.suspendedReason}`}
        </p>
      )}
      {product.status === 'DRAFT' && (
        <p className="text-sm text-gray-700">
          Sản phẩm nháp chưa hiển thị với khách. Khai báo đủ minh chứng cho tiêu chí bắt buộc rồi gửi duyệt.
        </p>
      )}
      {canSubmit && (
        <div className="space-y-1 text-sm" aria-label="Điều kiện gửi duyệt">
          <p className="font-medium">Điều kiện gửi duyệt</p>
          <ul className="space-y-1">
            {checklist.map((item) => (
              <li key={item.label} className="flex items-start gap-2">
                {item.ok ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary-800" aria-label="Đã đạt" />
                ) : (
                  <XCircle className="mt-0.5 size-4 shrink-0 text-red-700" aria-label="Chưa đạt" />
                )}
                <span>
                  {item.label}
                  {!item.ok && <span className="block text-xs text-red-800">{item.fix}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {canSubmit && (
          <Button isLoading={actions.submit.isPending} disabled={!ready} onClick={() => actions.submit.mutate()}>
            {product.status === 'SUSPENDED' ? 'Gửi duyệt lại' : 'Gửi duyệt'}
          </Button>
        )}
        {canToggle && (
          <Button
            variant="outline"
            isLoading={actions.visibility.isPending}
            onClick={() => actions.visibility.mutate(product.status === 'HIDDEN')}
          >
            {product.status === 'HIDDEN' ? 'Hiển thị lại' : 'Ẩn sản phẩm'}
          </Button>
        )}
        {product.status === 'ACTIVE' && (
          <Link href={`/products/${product.id}`} className={secondaryLink}>
            Xem trên cửa hàng
          </Link>
        )}
        {product.status === 'DRAFT' &&
          (confirmDelete ? (
            <>
              <Button
                variant="danger"
                isLoading={actions.remove.isPending}
                onClick={() =>
                  actions.remove.mutate(undefined, { onSuccess: () => router.replace(`/seller/products?shop=${product.shopId}`) })
                }
              >
                Xác nhận xóa
              </Button>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                Hủy
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
              Xóa nháp
            </Button>
          ))}
      </div>
      <ErrorMessage error={error} />
    </section>
  );
}

function GreenDossier({ dossier }: { dossier: ProductDossier }) {
  const productId = dossier.product.id;
  const actions = useSellerProductActions(productId);
  const [form, setForm] = useState<DossierTarget | null>(null);
  const withdrawing =
    (actions.withdrawCertification.isPending && actions.withdrawCertification.variables) ||
    (actions.withdrawEvidence.isPending && actions.withdrawEvidence.variables) ||
    (actions.withdrawClaim.isPending && actions.withdrawClaim.variables) ||
    null;
  const sellerActions = {
    mode: 'seller' as const,
    pendingId: withdrawing,
    onWithdraw: (target: DossierTarget, id: string) => {
      if (target === 'certification') actions.withdrawCertification.mutate(id);
      else if (target === 'evidence') actions.withdrawEvidence.mutate(id);
      else actions.withdrawClaim.mutate(id);
    },
    onEditClaim: (claim: ClaimRecord, close: () => void) => (
      <ClaimSubmitForm
        claim={claim}
        submitLabel="Lưu và gửi lại"
        isPending={actions.updateClaim.isPending}
        error={actions.updateClaim.error}
        onSubmit={(input) => actions.updateClaim.mutate({ itemId: claim.id, input }, { onSuccess: close })}
      />
    ),
  };
  const toggle = (target: DossierTarget) => setForm(form === target ? null : target);

  return (
    <section className={`${panel} space-y-5`} aria-labelledby="green-dossier-title">
      <header>
        <h2 id="green-dossier-title" className="text-lg font-semibold">
          Hồ sơ xanh
        </h2>
        <p className="text-sm text-gray-600">
          Mỗi chứng nhận, minh chứng, tuyên bố được Staff duyệt riêng. Hồ sơ khai báo thêm khi sản phẩm đang bán được gửi
          duyệt ngay.
        </p>
      </header>
      <ErrorMessage error={actions.withdrawCertification.error ?? actions.withdrawEvidence.error ?? actions.withdrawClaim.error} />

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Chứng nhận ({dossier.certifications.length})</h3>
          <Button size="sm" variant="outline" onClick={() => toggle('certification')}>
            {form === 'certification' ? 'Đóng' : 'Khai báo chứng nhận'}
          </Button>
        </div>
        {form === 'certification' && (
          <CertificationSubmitForm
            isPending={actions.submitCertification.isPending}
            error={actions.submitCertification.error}
            onSubmit={(input, reset) => actions.submitCertification.mutate(input, { onSuccess: reset })}
          />
        )}
        <CertificationRecords items={dossier.certifications} actions={sellerActions} />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Minh chứng theo tiêu chí ({dossier.evidences.length})</h3>
          <Button size="sm" variant="outline" onClick={() => toggle('evidence')}>
            {form === 'evidence' ? 'Đóng' : 'Khai báo minh chứng'}
          </Button>
        </div>
        {form === 'evidence' && (
          <EvidenceSubmitForm
            isPending={actions.submitEvidence.isPending}
            error={actions.submitEvidence.error}
            onSubmit={(input, reset) => actions.submitEvidence.mutate(input, { onSuccess: reset })}
          />
        )}
        <EvidenceRecords items={dossier.evidences} actions={sellerActions} />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Tuyên bố xanh ({dossier.claims.length})</h3>
          <Button size="sm" variant="outline" onClick={() => toggle('claim')}>
            {form === 'claim' ? 'Đóng' : 'Thêm tuyên bố'}
          </Button>
        </div>
        {form === 'claim' && (
          <ClaimSubmitForm
            isPending={actions.submitClaim.isPending}
            error={actions.submitClaim.error}
            onSubmit={(input, reset) => actions.submitClaim.mutate(input, { onSuccess: reset })}
          />
        )}
        <ClaimRecords items={dossier.claims} actions={sellerActions} />
      </div>
    </section>
  );
}

/** /seller/products/[productId] — UC-11 + UC-22 phía Seller: thông tin, trạng thái, hồ sơ xanh, điểm dự kiến, lịch sử. */
export function SellerProductEditor({ productId }: { productId: string }) {
  const query = useSellerProduct(productId);
  const actions = useSellerProductActions(productId);
  if (query.isPending) return <p role="status">Đang tải sản phẩm…</p>;
  if (query.isError) return <ErrorMessage error={query.error} />;
  const dossier = query.data;
  const { product } = dossier;
  const locked = product.status === 'PENDING_REVIEW';

  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <header>
        <Link href={`/seller/products?shop=${product.shopId}`} className="text-sm text-primary-900 hover:underline">
          ← Danh sách sản phẩm · {dossier.shop.name}
        </Link>
        <h1 className="mt-2 text-3xl font-bold">{product.name}</h1>
        <p className="text-sm text-gray-600">
          {formatVnd(product.price)} · Tồn kho {product.stock} · {product.category?.name ?? 'Chưa phân loại'}
        </p>
      </header>
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <StatusPanel dossier={dossier} />
          <GreenDossier dossier={dossier} />
        </div>
        <div className="space-y-5">
          <GreenScorePreviewCard preview={dossier.preview} />
          <section className={`${panel} space-y-3`} aria-labelledby="product-info-title">
            <h2 id="product-info-title" className="text-lg font-semibold">
              Thông tin sản phẩm
            </h2>
            {locked && <p className="text-sm text-amber-800">Đang chờ duyệt — chưa thể chỉnh sửa.</p>}
            <ProductForm
              key={`${product.id}-${product.status}`}
              defaults={{
                name: product.name,
                description: product.description,
                price: Number(product.price),
                stock: product.stock,
                weightGrams: product.weightGrams,
                categoryId: product.categoryId,
                images: product.images.map((image) => image.imageUrl),
              }}
              submitLabel="Lưu thay đổi"
              disabled={locked}
              isPending={actions.update.isPending}
              error={actions.update.error}
              onSubmit={(input) => actions.update.mutateAsync(input)}
              onStockConflict={async () => (await query.refetch()).data?.product.stock}
            />
          </section>
          <EvaluationHistory evaluations={dossier.evaluations} />
          {product.status === 'ACTIVE' && (
            <Link href={`/products/${product.id}`} className={primaryLink}>
              Xem trang sản phẩm công khai
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
