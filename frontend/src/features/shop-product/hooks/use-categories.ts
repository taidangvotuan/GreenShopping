'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { categoryApi } from '../services/category-api';
import type { CategoryInput } from '../types';
import { productKeys } from './use-products';

export const categoryKeys = {
  all: ['categories'] as const,
  tree: () => [...categoryKeys.all, 'tree'] as const,
  manage: () => [...categoryKeys.all, 'manage'] as const,
};

/** Cây danh mục ACTIVE (form sản phẩm của Seller, Storefront). */
export function useCategoryTree() {
  return useQuery({ queryKey: categoryKeys.tree(), queryFn: categoryApi.tree, staleTime: 5 * 60_000 });
}

/** UC-10: cây đầy đủ kèm số sản phẩm (STAFF, ADMIN). */
export function useManagedCategories() {
  return useQuery({ queryKey: categoryKeys.manage(), queryFn: categoryApi.manage });
}

/** Tạo / sửa / ẩn-hiện / xóa danh mục; làm mới cả facet danh mục của trang sản phẩm. */
export function useCategoryMutations() {
  const cache = useQueryClient();
  const refresh = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: categoryKeys.all }),
      cache.invalidateQueries({ queryKey: productKeys.lists() }),
    ]);
  return {
    create: useMutation({
      mutationFn: (input: CategoryInput) => categoryApi.create(input),
      onSuccess: async () => {
        await refresh();
        toast.success('Đã tạo danh mục');
      },
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: CategoryInput }) => categoryApi.update(id, input),
      onSuccess: async () => {
        await refresh();
        toast.success('Đã cập nhật danh mục');
      },
    }),
    remove: useMutation({
      mutationFn: (id: string) => categoryApi.remove(id),
      onSuccess: async () => {
        await refresh();
        toast.success('Đã xóa danh mục');
      },
    }),
  };
}
