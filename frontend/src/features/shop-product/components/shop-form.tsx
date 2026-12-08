'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Textarea } from '../../../shared/components/ui/textarea';
import { shopSchema, type ShopFormInput } from '../schemas';
import type { Shop, ShopInput } from '../types';

const shopProfileSchema = shopSchema.pick({ name: true, description: true, province: true });

export function ShopForm({
  shop,
  submitLabel,
  isPending,
  error,
  onSubmit,
}: {
  shop?: Shop;
  submitLabel: string;
  isPending: boolean;
  error: unknown;
  onSubmit: (input: ShopInput) => void;
}) {
  const { register, handleSubmit, formState: { errors } } = useForm<
    Pick<ShopFormInput, 'name' | 'description' | 'province'>
  >({
    resolver: zodResolver(shopProfileSchema),
    defaultValues: {
      name: shop?.name ?? '',
      description: shop?.description ?? '',
      province: shop?.province ?? '',
    },
  });

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={handleSubmit(onSubmit)}
    >
      <Input label="Tên shop" required error={errors.name?.message} {...register('name')} />
      <Textarea label="Giới thiệu shop" rows={3} error={errors.description?.message} {...register('description')} />
      <Input
        label="Tỉnh/thành gửi hàng"
        hint="Dùng ước lượng quãng đường và CO2e của đơn, ví dụ: TP Hồ Chí Minh."
        maxLength={100}
        error={errors.province?.message}
        {...register('province')}
      />
      <ErrorMessage error={error} />
      <Button type="submit" isLoading={isPending}>{submitLabel}</Button>
    </form>
  );
}
