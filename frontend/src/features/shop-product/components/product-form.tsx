'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Select } from '../../../shared/components/ui/select';
import { Textarea } from '../../../shared/components/ui/textarea';
import { useCategoryTree } from '../hooks/use-categories';
import { productSchema, type ProductFormInput, type ProductFormValues } from '../schemas';
import type { ProductInput } from '../types';
import { ProductImageUploader } from './product-image-uploader';

export interface ProductFormDefaults {
  name: string;
  description: string;
  price: number;
  stock: number;
  weightGrams: number | null;
  categoryId: string | null;
  images: string[];
}

/**
 * UC-11 <<include>> Tạo/cập nhật sản phẩm: tên, mô tả, giá, tồn kho, danh mục (cây 2 cấp ACTIVE), ảnh theo thứ tự.
 * Trạng thái không sửa ở đây: ẩn/hiện và gửi duyệt là thao tác riêng có kiểm tra nghiệp vụ ở backend.
 */
export function ProductForm({
  defaults,
  submitLabel,
  isPending,
  error,
  disabled,
  onSubmit,
}: {
  defaults?: ProductFormDefaults;
  submitLabel: string;
  isPending?: boolean;
  error?: unknown;
  disabled?: boolean;
  /** Trả Promise (mutateAsync) → form tự đặt lại trạng thái "chưa sửa" khi lưu thành công. */
  onSubmit: (input: ProductInput) => Promise<unknown> | void;
}) {
  const categories = useCategoryTree();
  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ProductFormInput, unknown, ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: defaults?.name ?? '',
      description: defaults?.description ?? '',
      price: defaults?.price ?? Number.NaN,
      stock: defaults?.stock ?? 0,
      weightGrams: defaults?.weightGrams ?? null,
      categoryId: defaults?.categoryId ?? '',
      images: (defaults?.images.length ? defaults.images : ['']).map((url) => ({ url })),
    },
  });

  const submit = (values: ProductFormValues) => {
    const result = onSubmit({
      name: values.name,
      description: values.description,
      price: values.price,
      stock: values.stock,
      weightGrams: values.weightGrams,
      categoryId: values.categoryId || null,
      images: values.images.map((item) => item.url.trim()),
    });
    // Lỗi đã hiển thị qua `error` của mutation → chỉ cần đặt lại form khi thành công
    if (result instanceof Promise) result.then(() => reset(values), () => undefined);
  };

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit(submit)}>
      <fieldset className="space-y-4" disabled={disabled}>
        <Input label="Tên sản phẩm" required error={errors.name?.message} {...register('name')} />
        <Textarea label="Mô tả" required rows={5} error={errors.description?.message} {...register('description')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Giá bán (VND)"
            type="number"
            inputMode="numeric"
            min={0}
            step={1000}
            required
            error={errors.price?.message}
            {...register('price', { valueAsNumber: true })}
          />
          <Input
            label="Tồn kho"
            type="number"
            inputMode="numeric"
            min={0}
            required
            error={errors.stock?.message}
            {...register('stock', { valueAsNumber: true })}
          />
          <Input
            label="Khối lượng giao hàng (g)"
            type="number"
            inputMode="numeric"
            min={1}
            max={1_000_000}
            step={1}
            hint="Khối lượng của một sản phẩm sau đóng gói. Bỏ trống nếu chưa xác định."
            error={errors.weightGrams?.message}
            {...register('weightGrams', {
              setValueAs: (value: string | number | null) => value === '' || value === null ? null : Number(value),
            })}
          />
          <Select label="Danh mục" error={errors.categoryId?.message} hint="Bắt buộc trước khi gửi duyệt" {...register('categoryId')}>
            <option value="">— Chưa phân loại —</option>
            {categories.data?.map((root) => (
              <optgroup key={root.id} label={root.name}>
                <option value={root.id}>{root.name} (chung)</option>
                {root.children.map((child) => (
                  <option key={child.id} value={child.id}>
                    {child.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </div>
        <ProductImageUploader
          control={control}
          register={register}
          setValue={setValue}
          errors={errors}
          disabled={disabled}
        />
      </fieldset>
      <ErrorMessage error={error} />
      {!disabled && (
        <Button type="submit" isLoading={isPending} disabled={!!defaults && !isDirty}>
          {submitLabel}
        </Button>
      )}
    </form>
  );
}
