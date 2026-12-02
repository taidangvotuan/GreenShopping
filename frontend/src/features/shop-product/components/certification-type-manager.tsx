'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Textarea } from '../../../shared/components/ui/textarea';
import { StatusBadge } from '../../cart-order/components/order-status-timeline';
import { panel } from '../../cart-order/components/checkout-summary';
import { useCertificationTypeMutations, useManagedCertificationTypes } from '../hooks/use-certifications';
import {
  blankToUndefined,
  certificationTypeSchema,
  type CertificationTypeFormInput,
  type CertificationTypeFormValues,
} from '../schemas';
import type { ManagedCertificationType } from '../types';

function CertificationTypeForm({
  type,
  isPending,
  error,
  onSubmit,
  onCancel,
}: {
  type?: ManagedCertificationType;
  isPending?: boolean;
  error?: unknown;
  onSubmit: (values: CertificationTypeFormValues) => void;
  onCancel?: () => void;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CertificationTypeFormInput, unknown, CertificationTypeFormValues>({
    resolver: zodResolver(certificationTypeSchema),
    defaultValues: {
      name: type?.name ?? '',
      issuer: type?.issuer ?? '',
      standardCode: type?.standardCode ?? '',
      description: type?.description ?? '',
    },
  });
  return (
    <form noValidate className="grid gap-3 sm:grid-cols-3" onSubmit={handleSubmit(onSubmit)}>
      <Input label="Tên chứng nhận" required error={errors.name?.message} {...register('name')} />
      <Input label="Tổ chức cấp" required error={errors.issuer?.message} {...register('issuer')} />
      <Input label="Mã tiêu chuẩn" placeholder="FSC, GRS…" error={errors.standardCode?.message} {...register('standardCode')} />
      <div className="sm:col-span-3">
        <Textarea label="Mô tả phạm vi" rows={2} error={errors.description?.message} {...register('description')} />
      </div>
      <div className="space-y-2 sm:col-span-3">
        <ErrorMessage error={error} />
        <div className="flex gap-2">
          <Button type="submit" isLoading={isPending}>
            {type ? 'Lưu' : 'Thêm loại chứng nhận'}
          </Button>
          {onCancel && (
            <Button type="button" variant="ghost" onClick={onCancel}>
              Hủy
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}

/** /admin/certifications — UC-20: thêm/sửa/ngưng sử dụng loại chứng nhận; không xóa loại đang được tham chiếu. */
export function CertificationTypeManager() {
  const query = useManagedCertificationTypes();
  const { create, update, remove } = useCertificationTypeMutations();
  const [editing, setEditing] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-3xl font-bold">Loại chứng nhận xanh</h1>
        <p className="mt-1 text-sm text-gray-600">
          Seller chỉ khai báo được loại đang sử dụng. Loại đã có hồ sơ sản phẩm tham chiếu chỉ có thể ngưng sử dụng.
        </p>
      </header>
      <div className={panel}>
        <CertificationTypeForm
          key={formKey}
          isPending={create.isPending}
          error={create.error}
          onSubmit={(values) => create.mutate(blankToUndefined(values), { onSuccess: () => setFormKey((key) => key + 1) })}
        />
      </div>
      <ErrorMessage error={query.error ?? remove.error ?? (editing ? null : update.error)} />
      {query.isPending && <p role="status">Đang tải loại chứng nhận…</p>}
      <ul className="space-y-2">
        {query.data?.map((type) => (
          <li key={type.id} className={`${panel} space-y-2`}>
            {editing === type.id ? (
              <CertificationTypeForm
                type={type}
                isPending={update.isPending}
                error={update.error}
                onCancel={() => setEditing(null)}
                onSubmit={(values) =>
                  update.mutate({ id: type.id, input: blankToUndefined(values) }, { onSuccess: () => setEditing(null) })
                }
              />
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {type.name}
                    {type.standardCode && <span className="text-xs text-gray-600">({type.standardCode})</span>}
                    <StatusBadge label={type.isActive ? 'Đang sử dụng' : 'Ngưng sử dụng'} tone={type.isActive ? 'green' : 'neutral'} />
                  </p>
                  <p className="text-sm text-gray-700">
                    {type.issuer} · {type.usageCount} hồ sơ sản phẩm
                  </p>
                  {type.description && <p className="text-sm text-gray-600">{type.description}</p>}
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(type.id)}>
                    Sửa
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    isLoading={update.isPending && update.variables?.id === type.id}
                    onClick={() => update.mutate({ id: type.id, input: { isActive: !type.isActive } })}
                  >
                    {type.isActive ? 'Ngưng sử dụng' : 'Dùng lại'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-700"
                    disabled={type.usageCount > 0}
                    title={type.usageCount > 0 ? 'Đang được hồ sơ sản phẩm tham chiếu' : undefined}
                    isLoading={remove.isPending && remove.variables === type.id}
                    onClick={() => remove.mutate(type.id)}
                  >
                    Xóa
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
