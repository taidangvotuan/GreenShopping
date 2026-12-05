'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Select } from '../../../shared/components/ui/select';
import { Textarea } from '../../../shared/components/ui/textarea';
import { useCertificationTypes, useGreenCriteria } from '../hooks/use-certifications';
import {
  blankToUndefined,
  certificationSubmitSchema,
  claimSubmitSchema,
  evidenceSubmitSchema,
  type CertificationSubmitInput,
  type ClaimSubmitInput,
  type ClaimSubmitValues,
  type EvidenceSubmitInput,
} from '../schemas';
import type {
  CertificationSubmission,
  ClaimRecord,
  ClaimSubmission,
  EvidenceSubmission,
} from '../types';
import { claimTypeLabels } from './green-status';

interface FormProps<T> {
  isPending?: boolean;
  error?: unknown;
  onSubmit: (input: T, reset: () => void) => void;
}

/** UC-11 <<extend>>: khai báo ProductCertification (loại, số hiệu, ngày cấp/hết hạn, tài liệu). */
export function CertificationSubmitForm({ isPending, error, onSubmit }: FormProps<CertificationSubmission>) {
  const types = useCertificationTypes();
  const [documentType, setDocumentType] = useState<'URL' | 'PDF'>('URL');
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<CertificationSubmitInput>({
    resolver: zodResolver(certificationSubmitSchema),
    defaultValues: { certificationId: '', certificateNumber: '', issuedAt: '', expiresAt: '', documentUrl: '' },
  });
  function changeDocumentType(type: 'URL' | 'PDF') {
    setDocumentType(type);
    setValue('documentUrl', '');
    setValue('document', undefined);
    clearErrors(['documentUrl', 'document']);
  }

  return (
    <form
      noValidate
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={handleSubmit((values) => onSubmit(values, () => {
        reset();
        setDocumentType('URL');
      }))}
    >
      <Select label="Loại chứng nhận" required error={errors.certificationId?.message} {...register('certificationId')}>
        <option value="">— Chọn loại —</option>
        {types.data?.map((type) => (
          <option key={type.id} value={type.id}>
            {type.name}
            {type.standardCode ? ` (${type.standardCode})` : ''}
          </option>
        ))}
      </Select>
      <Input label="Số hiệu chứng nhận" required error={errors.certificateNumber?.message} {...register('certificateNumber')} />
      <Input label="Ngày cấp" type="date" required error={errors.issuedAt?.message} {...register('issuedAt')} />
      <Input label="Ngày hết hạn" type="date" required error={errors.expiresAt?.message} {...register('expiresAt')} />
      <fieldset className="space-y-2 sm:col-span-2" disabled={isPending}>
        <legend className="text-sm font-semibold">Tài liệu chứng nhận</legend>
        <p className="text-xs text-gray-600">Mỗi loại chứng nhận có một tài liệu hiện hành.</p>
        <div className="flex gap-4 text-sm">
          {(['URL', 'PDF'] as const).map((type) => (
            <label key={type} className="flex items-center gap-2">
              <input
                type="radio"
                name="documentType"
                value={type}
                checked={documentType === type}
                onChange={() => changeDocumentType(type)}
              />
              {type === 'URL' ? 'Nhập URL' : 'Tải tệp PDF'}
            </label>
          ))}
        </div>
        {documentType === 'URL' ? (
          <Input
            label="URL tài liệu"
            required
            placeholder="https://…/chung-nhan.pdf"
            error={errors.documentUrl?.message}
            {...register('documentUrl')}
          />
        ) : (
          <Input
            label="Tệp PDF"
            type="file"
            accept="application/pdf,.pdf"
            required
            className="py-2"
            hint="Chọn một tệp PDF, tối đa 5 MiB."
            error={errors.document?.message ?? errors.documentUrl?.message}
            onChange={(event) => {
              clearErrors('documentUrl');
              setValue('document', event.currentTarget.files?.[0], { shouldValidate: true });
            }}
          />
        )}
      </fieldset>
      <div className="space-y-2 sm:col-span-2">
        <ErrorMessage error={error} />
        <Button type="submit" size="sm" isLoading={isPending}>
          Khai báo chứng nhận
        </Button>
      </div>
    </form>
  );
}

/** UC-11 <<extend>>: minh chứng cho một tiêu chí thuộc bộ đang áp dụng (mỗi tiêu chí một hồ sơ chờ duyệt). */
export function EvidenceSubmitForm({ isPending, error, onSubmit }: FormProps<EvidenceSubmission>) {
  const criteria = useGreenCriteria();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<EvidenceSubmitInput>({
    resolver: zodResolver(evidenceSubmitSchema),
    defaultValues: { criterionId: '', documentUrl: '', description: '', source: '', validFrom: '', validTo: '' },
  });
  if (criteria.data && criteria.data.criteria.length === 0) {
    return <p className="text-sm text-gray-600">Chưa có bộ tiêu chí xanh đang áp dụng. Vui lòng quay lại sau.</p>;
  }
  return (
    <form
      noValidate
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={handleSubmit((values) => onSubmit(blankToUndefined(values), () => reset()))}
    >
      <Select label="Tiêu chí" required error={errors.criterionId?.message} {...register('criterionId')}>
        <option value="">— Chọn tiêu chí —</option>
        {criteria.data?.criteria.map((criterion) => (
          <option key={criterion.id} value={criterion.id}>
            {criterion.name} · {criterion.weight}%{criterion.isRequired ? ' · bắt buộc' : ''}
          </option>
        ))}
      </Select>
      <Input label="Nguồn phát hành" placeholder="Vd. SGS Việt Nam" error={errors.source?.message} {...register('source')} />
      <Input label="Hiệu lực từ" type="date" required error={errors.validFrom?.message} {...register('validFrom')} />
      <Input label="Hiệu lực đến" type="date" required error={errors.validTo?.message} {...register('validTo')} />
      <div className="sm:col-span-2">
        <Input label="Tài liệu minh chứng (URL)" required error={errors.documentUrl?.message} {...register('documentUrl')} />
      </div>
      <div className="sm:col-span-2">
        <Textarea label="Mô tả minh chứng" rows={2} error={errors.description?.message} {...register('description')} />
      </div>
      <div className="space-y-2 sm:col-span-2">
        <ErrorMessage error={error} />
        <Button type="submit" size="sm" isLoading={isPending}>
          Khai báo minh chứng
        </Button>
      </div>
    </form>
  );
}

/** UC-11 <<extend>>: tuyên bố xanh (chỉ hiển thị công khai sau khi Staff duyệt). Dùng lại để sửa tuyên bố NEEDS_INFO. */
export function ClaimSubmitForm({
  claim,
  isPending,
  error,
  onSubmit,
  submitLabel = 'Gửi tuyên bố xanh',
}: FormProps<ClaimSubmission> & { claim?: ClaimRecord; submitLabel?: string }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ClaimSubmitInput, unknown, ClaimSubmitValues>({
    resolver: zodResolver(claimSubmitSchema),
    defaultValues: {
      claimType: claim?.claimType ?? 'RECYCLED',
      claimTitle: claim?.claimTitle ?? '',
      claimContent: claim?.claimContent ?? '',
      evidenceUrl: claim?.evidenceUrl ?? '',
    },
  });
  return (
    <form
      noValidate
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={handleSubmit((values) => onSubmit(blankToUndefined(values), () => reset()))}
    >
      <Select label="Loại tuyên bố" required error={errors.claimType?.message} {...register('claimType')}>
        {Object.entries(claimTypeLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      <Input label="Tiêu đề" required error={errors.claimTitle?.message} {...register('claimTitle')} />
      <div className="sm:col-span-2">
        <Textarea label="Nội dung tuyên bố" required rows={3} error={errors.claimContent?.message} {...register('claimContent')} />
      </div>
      <div className="sm:col-span-2">
        <Input label="Tài liệu minh chứng chính (URL, không bắt buộc)" error={errors.evidenceUrl?.message} {...register('evidenceUrl')} />
      </div>
      <div className="space-y-2 sm:col-span-2">
        <ErrorMessage error={error} />
        <Button type="submit" size="sm" isLoading={isPending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
