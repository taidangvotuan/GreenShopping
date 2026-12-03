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
import { certificationApi, certificationKeys } from '../services/certification-api';
import type { SellerCertificationData } from '../types';
import { documentLink } from './certification-document';
import { SellerCertificationList } from './certification-list';

const maxPdfBytes = 5 * 1024 * 1024;
const selectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-primary-900 focus:outline-none focus:ring-2 focus:ring-primary-100';

export function SellerCertificationLink() {
  const { user } = useCurrentUser();
  return user?.roles.includes('SELLER') ? (
    <Link href="/seller/certifications">Chứng nhận</Link>
  ) : null;
}

export function SellerCertifications() {
  const { user } = useCurrentUser();
  const sellerKey = certificationKeys.seller(user?.userId ?? '');
  const records = useQuery({
    queryKey: sellerKey,
    queryFn: certificationApi.listSeller,
    enabled: !!user?.roles.includes('SELLER'),
  });

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold sm:text-3xl">Chứng nhận sản phẩm</h1>
      {records.isPending ? (
        <p role="status" className="text-sm text-gray-600">
          Đang tải chứng nhận…
        </p>
      ) : !records.data ? (
        <div className="space-y-3">
          <ErrorMessage error={records.error} />
          <Button variant="outline" onClick={() => void records.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : (
        <>
          {records.data.products.length === 0 || records.data.types.length === 0 ? (
            <EmptyState
              title={
                records.data.products.length === 0
                  ? 'Shop chưa có sản phẩm để nộp chứng nhận'
                  : 'Chưa có loại chứng nhận để chọn'
              }
            />
          ) : (
            <CertificationSubmitForm data={records.data} sellerKey={sellerKey} />
          )}
          <section aria-labelledby="current-certifications" className="space-y-3">
            <h2 id="current-certifications" className="text-lg font-semibold">
              Chứng nhận hiện hành
            </h2>
            <SellerCertificationList records={records.data.certificates} />
          </section>
        </>
      )}
    </section>
  );
}

function CertificationSubmitForm({
  data,
  sellerKey,
}: {
  data: SellerCertificationData;
  sellerKey: ReturnType<typeof certificationKeys.seller>;
}) {
  const productSelectId = useId();
  const certificationSelectId = useId();
  const queryClient = useQueryClient();
  const [productId, setProductId] = useState('');
  const [certificationId, setCertificationId] = useState('');
  const [source, setSource] = useState<'URL' | 'PDF'>('URL');
  const [problem, setProblem] = useState<string>();
  const replacing = data.certificates.some(
    (item) => item.productId === productId && item.certificationId === certificationId,
  );
  const submission = useMutation({
    mutationFn: ({ product, fields }: { product: string; fields: FormData }) =>
      certificationApi.submit(product, fields),
    onSuccess: async (record) => {
      await queryClient.cancelQueries({ queryKey: sellerKey, exact: true });
      queryClient.setQueryData<SellerCertificationData>(
        sellerKey,
        (current) =>
          current && {
            ...current,
            certificates: [
              record,
              ...current.certificates.filter(
                (item) =>
                  item.productId !== record.productId ||
                  item.certificationId !== record.certificationId,
              ),
            ],
          },
      );
      toast.success('Đã gửi tài liệu chứng nhận để duyệt.');
      void queryClient.invalidateQueries({ queryKey: certificationKeys.all });
      void queryClient.invalidateQueries({ queryKey: productKeys.all });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productId || !certificationId || submission.isPending) return;

    const form = event.currentTarget;
    const fields = new FormData(form);
    fields.delete('documentType');
    const issuedAt = String(fields.get('issuedAt') ?? '');
    const expiresAt = String(fields.get('expiresAt') ?? '');
    if (!issuedAt || !expiresAt || expiresAt <= issuedAt) {
      setProblem('Ngày hết hạn phải sau ngày cấp.');
      return;
    }

    if (source === 'PDF') {
      const file = fields.get('document');
      if (
        !(file instanceof File) ||
        !/\.pdf$/i.test(file.name) ||
        file.size === 0 ||
        file.size > maxPdfBytes
      ) {
        setProblem('Chọn một tệp PDF có dung lượng tối đa 5 MiB.');
        return;
      }
    } else {
      const url = String(fields.get('documentUrl') ?? '').trim();
      if (!documentLink(url)) {
        setProblem('Nhập URL tài liệu bắt đầu bằng https:// hoặc http://.');
        return;
      }
      fields.set('documentUrl', url);
    }

    fields.set('certificateNumber', String(fields.get('certificateNumber') ?? '').trim());
    setProblem(undefined);
    submission.mutate(
      { product: productId, fields },
      {
        onSuccess: () => {
          form.reset();
          setProductId('');
          setCertificationId('');
          setSource('URL');
        },
      },
    );
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-6"
    >
      <h2 className="text-lg font-semibold">Nộp tài liệu chứng nhận</h2>
      <fieldset disabled={submission.isPending} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={productSelectId} className="text-sm font-semibold">
              Sản phẩm
            </label>
            <select
              id={productSelectId}
              value={productId}
              required
              className={selectClass}
              onChange={(event) => setProductId(event.target.value)}
            >
              <option value="">Chọn sản phẩm</option>
              {data.products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name} · {product.shopName}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={certificationSelectId} className="text-sm font-semibold">
              Loại chứng nhận
            </label>
            <select
              id={certificationSelectId}
              name="certificationId"
              value={certificationId}
              required
              className={selectClass}
              onChange={(event) => setCertificationId(event.target.value)}
            >
              <option value="">Chọn loại chứng nhận</option>
              {data.types.map((certification) => (
                <option key={certification.id} value={certification.id}>
                  {certification.name} · {certification.issuer}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Input name="certificateNumber" label="Số chứng nhận" maxLength={150} required />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input name="issuedAt" label="Ngày cấp" type="date" required />
          <Input name="expiresAt" label="Ngày hết hạn" type="date" required />
        </div>
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Cách nộp tài liệu</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="documentType"
                value="URL"
                checked={source === 'URL'}
                onChange={() => {
                  setSource('URL');
                  setProblem(undefined);
                }}
              />{' '}
              URL tài liệu
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="documentType"
                value="PDF"
                checked={source === 'PDF'}
                onChange={() => {
                  setSource('PDF');
                  setProblem(undefined);
                }}
              />{' '}
              Tệp PDF
            </label>
          </div>
          {source === 'PDF' ? (
            <Input
              key="PDF"
              name="document"
              label="Tệp chứng nhận PDF"
              type="file"
              accept=".pdf,application/pdf"
              hint="Tối đa 5 MiB."
              required
              className="h-auto py-2"
            />
          ) : (
            <Input
              key="URL"
              name="documentUrl"
              label="URL tài liệu"
              type="url"
              placeholder="https://…"
              maxLength={2048}
              required
            />
          )}
        </fieldset>
        {replacing && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
            Tài liệu này sẽ thay thế chứng nhận hiện hành của sản phẩm và được gửi duyệt lại.
          </p>
        )}
      </fieldset>
      {problem && (
        <p role="alert" className="text-sm text-red-800">
          {problem}
        </p>
      )}
      <ErrorMessage error={submission.error} />
      <Button type="submit" isLoading={submission.isPending}>
        {replacing ? 'Thay tài liệu và gửi duyệt' : 'Gửi duyệt'}
      </Button>
    </form>
  );
}
