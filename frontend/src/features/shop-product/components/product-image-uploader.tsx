'use client';

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useFieldArray, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import type { ProductFormInput, ProductFormValues } from '../schemas';

const MAX_IMAGES = 8;

/**
 * Danh sách ảnh sản phẩm theo thứ tự hiển thị (ProductImage.sort_order = vị trí, ảnh đầu là ảnh chính).
 * Chưa có lưu trữ tệp phía server → nhập URL http(s) hoặc đường dẫn tĩnh "/shopping/...".
 */
export function ProductImageUploader({
  control,
  register,
  errors,
  disabled,
}: {
  control: Control<ProductFormInput, unknown, ProductFormValues>;
  register: UseFormRegister<ProductFormInput>;
  errors: FieldErrors<ProductFormInput>;
  disabled?: boolean;
}) {
  const { fields, append, remove, move } = useFieldArray({ control, name: 'images' });
  const listError = errors.images?.message ?? errors.images?.root?.message;
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-semibold text-gray-900">
        Ảnh sản phẩm <span className="font-normal text-gray-600">(ảnh đầu tiên là ảnh chính, tối đa {MAX_IMAGES})</span>
      </legend>
      {fields.map((field, index) => (
        <div key={field.id} className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Input
              aria-label={`Đường dẫn ảnh ${index + 1}`}
              placeholder="https://… hoặc /shopping/ten-anh.png"
              error={errors.images?.[index]?.url?.message}
              {...register(`images.${index}.url` as const)}
            />
          </div>
          <Button type="button" variant="ghost" size="sm" className="mt-1.5" aria-label="Đưa ảnh lên" disabled={index === 0} onClick={() => move(index, index - 1)}>
            <ArrowUp className="size-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-1.5"
            aria-label="Đưa ảnh xuống"
            disabled={index === fields.length - 1}
            onClick={() => move(index, index + 1)}
          >
            <ArrowDown className="size-4" aria-hidden />
          </Button>
          <Button type="button" variant="ghost" size="sm" className="mt-1.5" aria-label="Xóa ảnh" disabled={fields.length === 1} onClick={() => remove(index)}>
            <Trash2 className="size-4" aria-hidden />
          </Button>
        </div>
      ))}
      {listError && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {listError}
        </p>
      )}
      {fields.length < MAX_IMAGES && (
        <Button type="button" variant="outline" size="sm" onClick={() => append({ url: '' })}>
          <Plus className="size-4" aria-hidden /> Thêm ảnh
        </Button>
      )}
    </fieldset>
  );
}
