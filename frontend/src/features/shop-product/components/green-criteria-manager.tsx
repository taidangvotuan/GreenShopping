'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { dateTime, panel } from '../../cart-order/components/checkout-summary';
import { StatusBadge } from '../../cart-order/components/order-status-timeline';
import { useGreenCriteria, useGreenCriteriaVersions, usePublishGreenCriteria } from '../hooks/use-certifications';
import { criteriaSchema, type CriteriaFormInput, type CriteriaFormValues } from '../schemas';
import type { GreenCriteriaSet } from '../types';

function CriteriaTable({ set }: { set: GreenCriteriaSet }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="text-gray-600">
          <tr>
            {['Mã', 'Tiêu chí', 'Trọng số', 'Bắt buộc'].map((title) => (
              <th key={title} scope="col" className="py-2 pr-3">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {set.criteria.map((criterion) => (
            <tr key={criterion.id} className="border-t border-gray-100 align-top">
              <td className="py-2 pr-3 font-mono text-xs">{criterion.code}</td>
              <td className="py-2 pr-3">
                <p className="font-medium">{criterion.name}</p>
                {criterion.description && <p className="text-xs text-gray-600">{criterion.description}</p>}
              </td>
              <td className="py-2 pr-3 tabular-nums">{criterion.weight}%</td>
              <td className="py-2 pr-3">{criterion.isRequired ? 'Có' : 'Không'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CriteriaEditor({ current, onDone }: { current: GreenCriteriaSet; onDone: () => void }) {
  const publish = usePublishGreenCriteria();
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<CriteriaFormInput, unknown, CriteriaFormValues>({
    resolver: zodResolver(criteriaSchema),
    defaultValues: {
      criteria: current.criteria.length
        ? current.criteria.map(({ code, name, description, weight, isRequired }) => ({
            code,
            name,
            description: description ?? '',
            weight,
            isRequired,
          }))
        : [{ code: '', name: '', description: '', weight: 100, isRequired: true }],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'criteria' });
  const watched = useWatch({ control, name: 'criteria' });
  const total = Math.round((watched ?? []).reduce((sum, item) => sum + (Number(item?.weight) || 0) * 100, 0)) / 100;

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={handleSubmit((values) =>
        publish.mutate(
          values.criteria.map((item) => ({ ...item, description: item.description || undefined })),
          { onSuccess: onDone },
        ),
      )}
    >
      {fields.map((field, index) => (
        <fieldset key={field.id} className="grid gap-2 rounded-lg border border-gray-200 p-3 sm:grid-cols-[9rem_1fr_6rem_auto_auto] sm:items-start">
          <legend className="sr-only">Tiêu chí {index + 1}</legend>
          <Input aria-label="Mã tiêu chí" placeholder="RECYCLED_MATERIAL" error={errors.criteria?.[index]?.code?.message} {...register(`criteria.${index}.code` as const)} />
          <div className="space-y-2">
            <Input aria-label="Tên tiêu chí" placeholder="Tên tiêu chí" error={errors.criteria?.[index]?.name?.message} {...register(`criteria.${index}.name` as const)} />
            <Input aria-label="Mô tả yêu cầu" placeholder="Mô tả yêu cầu cần đáp ứng" error={errors.criteria?.[index]?.description?.message} {...register(`criteria.${index}.description` as const)} />
          </div>
          <Input
            aria-label="Trọng số"
            type="number"
            step="0.01"
            min={0.01}
            max={100}
            error={errors.criteria?.[index]?.weight?.message}
            {...register(`criteria.${index}.weight` as const, { valueAsNumber: true })}
          />
          <label className="flex h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-4" {...register(`criteria.${index}.isRequired` as const)} /> Bắt buộc
          </label>
          <Button type="button" variant="ghost" size="sm" className="mt-1.5" aria-label="Xóa tiêu chí" disabled={fields.length === 1} onClick={() => remove(index)}>
            <Trash2 className="size-4" aria-hidden />
          </Button>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={fields.length >= 20}
          onClick={() => append({ code: '', name: '', description: '', weight: 0, isRequired: false })}
        >
          <Plus className="size-4" aria-hidden /> Thêm tiêu chí
        </Button>
        <p className={`text-sm font-semibold ${total === 100 ? 'text-primary-800' : 'text-red-700'}`} aria-live="polite">
          Tổng trọng số: {total}/100
        </p>
      </div>
      {(errors.criteria?.root?.message ?? errors.criteria?.message) && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {errors.criteria?.root?.message ?? errors.criteria?.message}
        </p>
      )}
      <ErrorMessage error={publish.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" isLoading={publish.isPending}>
          Công bố phiên bản mới
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Hủy
        </Button>
      </div>
      <p className="text-xs text-gray-600">
        Công bố sẽ đóng phiên bản hiện tại và tạo phiên bản mới; các lần đánh giá đã lưu giữ nguyên tiêu chí và trọng số
        cũ. Minh chứng của Seller khớp tiêu chí theo mã nên giữ nguyên mã khi chỉ đổi trọng số.
      </p>
    </form>
  );
}

/** /admin/green-criteria — UC-20 / FR-21: ADMIN quản lý bộ tiêu chí xanh theo phiên bản (tổng trọng số = 100). */
export function GreenCriteriaManager({ canEdit }: { canEdit: boolean }) {
  const active = useGreenCriteria();
  const versions = useGreenCriteriaVersions();
  const [editing, setEditing] = useState(false);

  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Tiêu chí xanh</h1>
          <p className="mt-1 text-sm text-gray-600">
            Mỗi tiêu chí được chấm từ 0 đến 100 dựa trên minh chứng còn hiệu lực. Green Score là tổng điểm đóng góp sau
            khi nhân điểm từng tiêu chí với trọng số. Ví dụ, điểm 85 với trọng số 20% đóng góp 17 điểm.
          </p>
        </div>
        {canEdit && active.data && !editing && <Button onClick={() => setEditing(true)}>Tạo phiên bản mới</Button>}
      </header>
      <ErrorMessage error={active.error} />
      {active.isPending && <p role="status">Đang tải bộ tiêu chí…</p>}
      {active.data && (
        <div className={`${panel} space-y-3`}>
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {active.data.ruleVersion ? `Phiên bản đang áp dụng: v${active.data.ruleVersion}` : 'Chưa có bộ tiêu chí'}
            {active.data.ruleVersion && <StatusBadge label={`Tổng ${active.data.totalWeight}%`} tone="green" />}
          </h2>
          {active.data.effectiveFrom && (
            <p className="text-sm text-gray-600">
              Hiệu lực từ {dateTime(active.data.effectiveFrom)}
              {active.data.updatedBy && ` · cập nhật bởi ${active.data.updatedBy.fullName}`}
            </p>
          )}
          {editing ? <CriteriaEditor current={active.data} onDone={() => setEditing(false)} /> : <CriteriaTable set={active.data} />}
        </div>
      )}
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Lịch sử phiên bản</h2>
        <ErrorMessage error={versions.error} />
        {versions.data?.map((set) => (
          <details key={set.ruleVersion} className={panel}>
            <summary className="cursor-pointer">
              <span className="ml-1 inline-flex flex-wrap items-center gap-2">
                <b>v{set.ruleVersion}</b>
                <StatusBadge label={set.isActive ? 'Đang áp dụng' : 'Đã đóng'} tone={set.isActive ? 'green' : 'neutral'} />
                <span className="text-sm text-gray-600">
                  {set.effectiveFrom && dateTime(set.effectiveFrom)}
                  {set.effectiveTo && ` → ${dateTime(set.effectiveTo)}`} · {set.criteria.length} tiêu chí
                </span>
              </span>
            </summary>
            <div className="mt-3">
              <CriteriaTable set={set} />
            </div>
          </details>
        ))}
      </section>
    </section>
  );
}
