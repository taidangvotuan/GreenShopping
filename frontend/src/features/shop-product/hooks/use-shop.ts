'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { currentUserQueryKey } from '../../auth-user';
import { shopApi } from '../services/shop-api';
import type { ShopInput, ShopStatus } from '../types';
import { productKeys } from './use-products';

export const shopKeys = {
  all: ['shops'] as const,
  mine: () => [...shopKeys.all, 'mine'] as const,
  approvals: (status: ShopStatus, page: number) => [...shopKeys.all, 'approvals', status, page] as const,
};

/** UC-15: shop do người dùng sở hữu (mọi trạng thái). */
export function useMyShops(enabled = true) {
  return useQuery({ queryKey: shopKeys.mine(), queryFn: shopApi.mine, enabled });
}

export function useRegisterShop() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (input: ShopInput) => shopApi.register(input),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: shopKeys.mine() });
      toast.success('Đã gửi hồ sơ mở shop. Nhân viên vận hành sẽ duyệt sớm.');
    },
  });
}

export function useUpdateShop() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ shopId, input }: { shopId: string; input: ShopInput }) => shopApi.update(shopId, input),
    onSuccess: async (shop) => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: shopKeys.mine() }),
        cache.invalidateQueries({ queryKey: productKeys.all }),
      ]);
      toast.success(shop.status === 'PENDING' ? 'Đã cập nhật và gửi duyệt lại hồ sơ shop' : 'Đã cập nhật thông tin shop');
    },
  });
}

/** STAFF/ADMIN: hàng đợi hồ sơ shop. */
export function useShopApprovals(status: ShopStatus, page: number) {
  return useQuery({ queryKey: shopKeys.approvals(status, page), queryFn: () => shopApi.approvals(status, page) });
}

export function useReviewShop() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ shopId, reason }: { shopId: string; reason?: string }) =>
      reason === undefined ? shopApi.approve(shopId) : shopApi.reject(shopId, reason),
    onSuccess: async (result) => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: shopKeys.all }),
        cache.invalidateQueries({ queryKey: currentUserQueryKey }),
      ]);
      toast.success(
        result.shop.status === 'ACTIVE'
          ? `Đã duyệt shop ${result.shop.name}${result.grantedSellerRole ? ' và cấp vai trò Người bán' : ''}`
          : `Đã từ chối hồ sơ shop ${result.shop.name}`,
      );
    },
  });
}
