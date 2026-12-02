'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Textarea } from '../../../shared/components/ui/textarea';
import { blankToUndefined, shopSchema, type ShopFormInput, type ShopFormValues } from '../schemas';
import type { Shop, ShopInput } from '../types';

/**
 * UC-15: thông tin shop — tên, slug (UNIQUE, bỏ trống để tự sinh), mô tả, logo, màu thương hiệu #RRGGBB,
 * phí giao hàng. Dùng cho cả đăng ký mở shop và cập nhật shop.
 */
export function ShopForm({
  shop,
  submitLabel,
  isPending,
  error,
  onSubmit,
}: {
  shop?: Shop;
  submitLabel: string;
  isPending?: boolean;
  error?: unknown;
  onSubmit: (input: ShopInput) => void;
}) {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<ShopFormInput, unknown, ShopFormValues>({
    resolver: zodResolver(shopSchema),
    defaultValues: {
      name: shop?.name ?? '',
      slug: shop?.slug ?? '',
      description: shop?.description ?? '',
      logoUrl: shop?.logoUrl ?? '',
      brandColor: shop?.brandColor ?? '#2E7D32',
      shippingFee: shop ? Number(shop.shippingFee) : 0,
    },
  });
  const color = watch('brandColor');

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit((values) => onSubmit(blankToUndefined(values)))}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Tên shop" required error={errors.name?.message} {...register('name')} />
        <Input
          label="Đường dẫn (slug)"
          placeholder="tu-dong-tao-tu-ten-shop"
          hint="Chữ thường không dấu; bỏ trống để hệ thống tự tạo"
          error={errors.slug?.message}
          {...register('slug')}
        />
      </div>
      <Textarea label="Giới thiệu shop" rows={3} error={errors.description?.message} {...register('description')} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Input label="Logo (URL)" placeholder="https://…" error={errors.logoUrl?.message} {...register('logoUrl')} />
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Input label="Màu thương hiệu" placeholder="#2E7D32" error={errors.brandColor?.message} {...register('brandColor')} />
          </div>
          <span
            aria-hidden
            className="mb-1.5 size-8 shrink-0 rounded-md border border-gray-300"
            style={{ backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(color ?? '') ? color : 'transparent' }}
          />
        </div>
        <Input
          label="Phí giao hàng (VND)"
          type="number"
          min={0}
          step={1000}
          error={errors.shippingFee?.message}
          {...register('shippingFee', { valueAsNumber: true })}
        />
      </div>
      <ErrorMessage error={error} />
      <Button type="submit" isLoading={isPending}>
        {submitLabel}
      </Button>
    </form>
  );
}
