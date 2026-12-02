'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Select } from '../../../shared/components/ui/select';
import { panel } from '../../cart-order/components/checkout-summary';
import { useCategoryMutations, useManagedCategories } from '../hooks/use-categories';
import { categorySchema, type CategoryFormInput, type CategoryFormValues } from '../schemas';
import type { CategoryNode } from '../types';
import { categoryStatusMeta, MetaBadge } from './green-status';

function CategoryForm({
  roots,
  category,
  isPending,
  error,
  onSubmit,
  onCancel,
}: {
  roots: CategoryNode[];
  category?: CategoryNode;
  isPending?: boolean;
  error?: unknown;
  onSubmit: (values: CategoryFormValues) => void;
  onCancel?: () => void;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CategoryFormInput, unknown, CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: category?.name ?? '', slug: category?.slug ?? '', parentId: category?.parentId ?? '' },
  });
  // Danh mục đang có con không thể trở thành danh mục cấp 2
  const canHaveParent = !category || category.children.length === 0;
  return (
    <form noValidate className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end" onSubmit={handleSubmit(onSubmit)}>
      <Input label="Tên danh mục" required error={errors.name?.message} {...register('name')} />
      <Input label="Slug" placeholder="tự tạo nếu bỏ trống" error={errors.slug?.message} {...register('slug')} />
      <Select label="Danh mục cha" disabled={!canHaveParent} hint={canHaveParent ? 'Tối đa 2 cấp' : 'Đang có danh mục con'} {...register('parentId')}>
        <option value="">— Danh mục gốc —</option>
        {roots
          .filter((root) => root.id !== category?.id)
          .map((root) => (
            <option key={root.id} value={root.id}>
              {root.name}
            </option>
          ))}
      </Select>
      <div className="flex gap-2 pb-0.5">
        <Button type="submit" isLoading={isPending}>
          {category ? 'Lưu' : 'Thêm'}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Hủy
          </Button>
        )}
      </div>
      <div className="sm:col-span-4">
        <ErrorMessage error={error} />
      </div>
    </form>
  );
}

/** /admin/categories — UC-10: danh mục 2 cấp; ẩn cha ẩn cả con; không xóa danh mục đang có sản phẩm/danh mục con. */
export function CategoryManager() {
  const query = useManagedCategories();
  const { create, update, remove } = useCategoryMutations();
  const [editing, setEditing] = useState<string | null>(null);
  // Đổi key → form thêm mới trống lại, CHỈ sau khi tạo thành công (lỗi thì giữ nguyên dữ liệu đã nhập)
  const [formKey, setFormKey] = useState(0);
  const roots = query.data ?? [];

  const row = (node: CategoryNode, level: 0 | 1) => (
    <li key={node.id} className={level ? 'ml-6 border-l border-gray-200 pl-4' : ''}>
      {editing === node.id ? (
        <div className="py-2">
          <CategoryForm
            roots={roots}
            category={node}
            isPending={update.isPending}
            error={update.error}
            onCancel={() => setEditing(null)}
            onSubmit={(values) =>
              update.mutate(
                { id: node.id, input: { name: values.name, slug: values.slug || undefined, parentId: values.parentId || null } },
                { onSuccess: () => setEditing(null) },
              )
            }
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 py-2">
          <p className="flex flex-wrap items-center gap-2">
            <span className={level ? '' : 'font-semibold'}>{node.name}</span>
            <span className="text-xs text-gray-500">/{node.slug}</span>
            <MetaBadge meta={categoryStatusMeta[node.status]} />
            <span className="text-xs text-gray-600">{node.productCount ?? 0} sản phẩm</span>
          </p>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="ghost" onClick={() => setEditing(node.id)}>
              Sửa
            </Button>
            <Button
              size="sm"
              variant="ghost"
              isLoading={update.isPending && update.variables?.id === node.id}
              onClick={() => update.mutate({ id: node.id, input: { status: node.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } })}
            >
              {node.status === 'ACTIVE' ? 'Ẩn' : 'Hiện'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-red-700"
              disabled={(node.productCount ?? 0) > 0 || node.children.length > 0}
              title={(node.productCount ?? 0) > 0 ? 'Đang có sản phẩm — hãy ẩn thay vì xóa' : node.children.length ? 'Còn danh mục con' : undefined}
              isLoading={remove.isPending && remove.variables === node.id}
              onClick={() => remove.mutate(node.id)}
            >
              Xóa
            </Button>
          </div>
        </div>
      )}
      {level === 0 && node.children.length > 0 && <ul>{node.children.map((child) => row(child, 1))}</ul>}
    </li>
  );

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="text-3xl font-bold">Danh mục sản phẩm</h1>
        <p className="mt-1 text-sm text-gray-600">
          Danh mục 2 cấp dùng để phân loại và lọc sản phẩm. Ẩn danh mục cha sẽ ẩn cả danh mục con; danh mục đang có sản
          phẩm không thể xóa.
        </p>
      </header>
      <div className={panel}>
        <h2 className="mb-3 font-semibold">Thêm danh mục</h2>
        <CategoryForm
          key={formKey}
          roots={roots}
          isPending={create.isPending}
          error={create.error}
          onSubmit={(values) =>
            create.mutate(
              { name: values.name, slug: values.slug || undefined, parentId: values.parentId || undefined },
              { onSuccess: () => setFormKey((key) => key + 1) },
            )
          }
        />
      </div>
      <ErrorMessage error={query.error ?? remove.error ?? (editing ? null : update.error)} />
      {query.isPending && <p role="status">Đang tải danh mục…</p>}
      {query.data?.length === 0 && <p>Chưa có danh mục nào.</p>}
      {!!roots.length && <ul className={`${panel} divide-y divide-gray-100`}>{roots.map((node) => row(node, 0))}</ul>}
    </section>
  );
}
