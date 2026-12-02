import { apiRequest } from '../../../shared/lib/api-client';
import type {
  OwnedShop,
  Paged,
  Shop,
  ShopApprovalItem,
  ShopInput,
  ShopReviewResult,
  ShopStatus,
} from '../types';
import { query } from './green-evaluation-api';

/** UC-15 — đăng ký/cập nhật shop (chủ shop) và duyệt shop (STAFF, ADMIN). */
export const shopApi = {
  register: (input: ShopInput) => apiRequest<Shop>('post', '/shops', input),
  mine: () => apiRequest<OwnedShop[]>('get', '/shops/mine'),
  update: (shopId: string, input: ShopInput) => apiRequest<Shop>('patch', `/shops/${shopId}`, input),
  approvals: (status: ShopStatus, page: number) =>
    apiRequest<Paged<ShopApprovalItem>>('get', `/shop-approvals${query({ status, page })}`),
  approve: (shopId: string) => apiRequest<ShopReviewResult>('post', `/shop-approvals/${shopId}/approve`),
  reject: (shopId: string, reason: string) =>
    apiRequest<ShopReviewResult>('post', `/shop-approvals/${shopId}/reject`, { reason }),
};
