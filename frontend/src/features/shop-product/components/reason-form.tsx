'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Button } from '../../../shared/components/ui/button';
import { Textarea } from '../../../shared/components/ui/textarea';
import { reasonSchema, type ReasonFormInput } from '../schemas';

/**
 * Form nhập lý do bắt buộc (từ chối hồ sơ, yêu cầu bổ sung, tạm gỡ sản phẩm, từ chối shop).
 * Backend cũng bắt buộc (DTO + CHECK của CSDL); form này chặn sớm để người duyệt không gửi lý do rỗng.
 */
export function ReasonForm({
  label,
  submitLabel,
  placeholder,
  isPending,
  onSubmit,
  onCancel,
  variant = 'danger',
}: {
  label: string;
  submitLabel: string;
  placeholder?: string;
  isPending?: boolean;
  onSubmit: (reason: string) => void;
  onCancel?: () => void;
  variant?: 'danger' | 'primary';
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ReasonFormInput>({ resolver: zodResolver(reasonSchema), defaultValues: { reason: '' } });
  return (
    <form
      noValidate
      className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3"
      onSubmit={handleSubmit((values) => onSubmit(values.reason.trim()))}
    >
      <Textarea label={label} rows={3} placeholder={placeholder} error={errors.reason?.message} {...register('reason')} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" variant={variant} isLoading={isPending}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Hủy
          </Button>
        )}
      </div>
    </form>
  );
}
