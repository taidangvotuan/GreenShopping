'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { sellerProductApi } from '../services/seller-product-api';
import type {
  CertificationSubmission,
  ClaimSubmission,
  EvidenceSubmission,
  ManagedProductParams,
  ProductInput,
  ProductUpdateInput,
} from '../types';
import { productKeys } from './use-products';
import { shopKeys } from './use-shop';

export const sellerKeys = {
  all: ['seller'] as const,
  products: (shopId: string, params: ManagedProductParams) => [...sellerKeys.all, 'products', shopId, params] as const,
  product: (productId: string) => [...sellerKeys.all, 'product', productId] as const,
  alerts: () => [...sellerKeys.all, 'alerts'] as const,
};

/** Làm mới mọi dữ liệu kênh người bán + danh mục công khai (trạng thái sản phẩm ảnh hưởng Storefront). */
function useRefreshSeller() {
  const cache = useQueryClient();
  return () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: sellerKeys.all }),
      cache.invalidateQueries({ queryKey: shopKeys.mine() }),
      cache.invalidateQueries({ queryKey: productKeys.all }),
    ]);
}

export function useSellerProducts(shopId: string | undefined, params: ManagedProductParams) {
  return useQuery({
    queryKey: sellerKeys.products(shopId ?? '', params),
    queryFn: () => sellerProductApi.list(shopId!, params),
    enabled: !!shopId,
    placeholderData: keepPreviousData,
  });
}

/** Chi tiết + hồ sơ xanh + Green Score dự kiến của một sản phẩm. */
export function useSellerProduct(productId: string) {
  return useQuery({ queryKey: sellerKeys.product(productId), queryFn: () => sellerProductApi.get(productId) });
}

export function useGreenAlerts() {
  return useQuery({ queryKey: sellerKeys.alerts(), queryFn: sellerProductApi.alerts });
}

export function useCreateProduct(shopId: string) {
  const refresh = useRefreshSeller();
  return useMutation({
    mutationFn: (input: ProductInput) => sellerProductApi.create(shopId, input),
    onSuccess: async () => {
      await refresh();
      toast.success('Đã tạo sản phẩm nháp. Hãy khai báo hồ sơ xanh rồi gửi duyệt.');
    },
  });
}

/** Mọi thao tác trên một sản phẩm: sửa, xóa nháp, ẩn/hiện, gửi duyệt, khai báo/rút hồ sơ xanh. */
export function useSellerProductActions(productId: string) {
  const refresh = useRefreshSeller();
  const done = (message: string) => async () => {
    await refresh();
    toast.success(message);
  };
  return {
    update: useMutation({
      mutationFn: (input: ProductUpdateInput) => sellerProductApi.update(productId, input),
      onSuccess: done('Đã lưu thay đổi sản phẩm'),
    }),
    remove: useMutation({
      mutationFn: () => sellerProductApi.remove(productId),
      onSuccess: done('Đã xóa sản phẩm nháp'),
    }),
    visibility: useMutation({
      mutationFn: (visible: boolean) => sellerProductApi.setVisibility(productId, visible),
      onSuccess: async (product) => {
        await refresh();
        toast.success(product.status === 'HIDDEN' ? 'Đã ẩn sản phẩm' : 'Sản phẩm đã hiển thị trở lại');
      },
    }),
    submit: useMutation({
      mutationFn: () => sellerProductApi.submit(productId),
      onSuccess: done('Đã gửi sản phẩm và hồ sơ xanh để kiểm duyệt'),
    }),
    submitCertification: useMutation({
      mutationFn: (input: CertificationSubmission) => sellerProductApi.submitCertification(productId, input),
      onSuccess: done('Đã khai báo chứng nhận'),
    }),
    withdrawCertification: useMutation({
      mutationFn: (itemId: string) => sellerProductApi.withdrawCertification(productId, itemId),
      onSuccess: done('Đã rút hồ sơ chứng nhận'),
    }),
    submitEvidence: useMutation({
      mutationFn: (input: EvidenceSubmission) => sellerProductApi.submitEvidence(productId, input),
      onSuccess: done('Đã khai báo minh chứng'),
    }),
    withdrawEvidence: useMutation({
      mutationFn: (itemId: string) => sellerProductApi.withdrawEvidence(productId, itemId),
      onSuccess: done('Đã rút minh chứng'),
    }),
    submitClaim: useMutation({
      mutationFn: (input: ClaimSubmission) => sellerProductApi.submitClaim(productId, input),
      onSuccess: done('Đã gửi tuyên bố xanh'),
    }),
    updateClaim: useMutation({
      mutationFn: ({ itemId, input }: { itemId: string; input: Partial<ClaimSubmission> }) =>
        sellerProductApi.updateClaim(productId, itemId, input),
      onSuccess: done('Đã cập nhật và gửi lại tuyên bố xanh'),
    }),
    withdrawClaim: useMutation({
      mutationFn: (itemId: string) => sellerProductApi.withdrawClaim(productId, itemId),
      onSuccess: done('Đã rút tuyên bố xanh'),
    }),
  };
}
