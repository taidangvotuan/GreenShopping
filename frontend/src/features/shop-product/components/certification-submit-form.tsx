'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { DateInput } from '../../../shared/components/ui/date-input';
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
import { DocumentSourceField, type DocumentMode } from './document-source-field';
import { claimTypeLabels, CRITERION_REQUIREMENT_NOTE } from './green-status';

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
    control,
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
      <Controller
        control={control}
        name="issuedAt"
        render={({ field }) => (
          <DateInput label="Ngày cấp" required value={field.value} onChange={field.onChange} onBlur={field.onBlur} error={errors.issuedAt?.message} />
        )}
      />
      <Controller
        control={control}
        name="expiresAt"
        render={({ field }) => (
          <DateInput label="Ngày hết hạn" required value={field.value} onChange={field.onChange} onBlur={field.onBlur} error={errors.expiresAt?.message} />
        )}
      />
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
  const [documentMode, setDocumentMode] = useState<DocumentMode>('URL');
  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<EvidenceSubmitInput>({
    resolver: zodResolver(evidenceSubmitSchema),
    defaultValues: { criterionId: '', documentUrl: '', description: '', source: '', validFrom: '', validTo: '' },
  });
  function changeDocumentMode(mode: DocumentMode) {
    setDocumentMode(mode);
    setValue('documentUrl', '');
    setValue('document', undefined);
    clearErrors(['documentUrl', 'document']);
  }
  if (criteria.data && criteria.data.criteria.length === 0) {
    return <p className="text-sm text-gray-600">Chưa có bộ tiêu chí xanh đang áp dụng. Vui lòng quay lại sau.</p>;
  }
  return (
    <form
      noValidate
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={handleSubmit((values) => onSubmit(blankToUndefined(values), () => {
        reset();
        setDocumentMode('URL');
      }))}
    >
      <p className="rounded-lg bg-gray-50 p-3 text-xs text-gray-700 sm:col-span-2">{CRITERION_REQUIREMENT_NOTE}</p>
      <Select label="Tiêu chí" required error={errors.criterionId?.message} {...register('criterionId')}>
        <option value="">— Chọn tiêu chí —</option>
        {criteria.data?.criteria.map((criterion) => (
          <option key={criterion.id} value={criterion.id}>
            {criterion.name} · {criterion.weight}% · {criterion.isRequired ? 'Bắt buộc' : 'Không bắt buộc (cộng điểm)'}
          </option>
        ))}
      </Select>
      <Input label="Nguồn phát hành" placeholder="Vd. SGS Việt Nam" error={errors.source?.message} {...register('source')} />
      <Controller
        control={control}
        name="validFrom"
        render={({ field }) => (
          <DateInput
            label="Hiệu lực từ"
            required
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            hint="Chọn ngày bất kỳ; ngày ở tương lai được tính vào Green Score công bố từ ngày đó."
            error={errors.validFrom?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="validTo"
        render={({ field }) => (
          <DateInput label="Hiệu lực đến" required value={field.value} onChange={field.onChange} onBlur={field.onBlur} error={errors.validTo?.message} />
        )}
      />
      <div className="sm:col-span-2">
        <DocumentSourceField
          legend="Tài liệu minh chứng"
          required
          disabled={isPending}
          mode={documentMode}
          onModeChange={changeDocumentMode}
          url={register('documentUrl')}
          urlError={errors.documentUrl?.message}
          fileError={errors.document?.message}
          onFileChange={(file) => {
            clearErrors('documentUrl');
            setValue('document', file, { shouldValidate: true });
          }}
        />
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
  // Đang sửa tuyên bố có tệp đính kèm → mở sẵn chế độ tệp; không chọn tệp mới thì giữ tệp cũ
  const initialMode: DocumentMode = claim?.evidenceMime ? 'FILE' : 'URL';
  const [documentMode, setDocumentMode] = useState<DocumentMode>(initialMode);
  const hasExisting = Boolean(claim?.evidenceUrl || claim?.evidenceMime);
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    clearErrors,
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
  function changeDocumentMode(mode: DocumentMode) {
    setDocumentMode(mode);
    // Quay lại chế độ URL của tuyên bố đang có URL → hiện lại URL cũ thay vì ô trống
    setValue('evidenceUrl', mode === 'URL' ? (claim?.evidenceUrl ?? '') : '');
    setValue('document', undefined);
    clearErrors(['evidenceUrl', 'document']);
  }
  return (
    <form
      noValidate
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={handleSubmit((values) => onSubmit(blankToUndefined(values), () => {
        reset();
        setDocumentMode(initialMode);
      }))}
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
        <DocumentSourceField
          legend="Tài liệu minh chứng chính"
          description={hasExisting ? 'Để trống để giữ tài liệu hiện tại; nhập URL mới hoặc chọn tệp mới để thay thế.' : undefined}
          disabled={isPending}
          mode={documentMode}
          onModeChange={changeDocumentMode}
          url={register('evidenceUrl')}
          urlError={errors.evidenceUrl?.message}
          fileError={errors.document?.message}
          fileHint={
            claim?.evidenceMime
              ? 'Đang có tệp đã tải lên. Chọn tệp PDF, JPG, PNG hoặc WebP khác (tối đa 5 MiB) để thay.'
              : undefined
          }
          onFileChange={(file) => {
            clearErrors('evidenceUrl');
            setValue('document', file, { shouldValidate: true });
          }}
        />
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
