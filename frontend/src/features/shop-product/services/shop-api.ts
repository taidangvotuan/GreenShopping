import { apiRequest } from '../../../shared/lib/api-client';
import type { OwnedShop, Paged, Shop, ShopApprovalItem, ShopInput, ShopReviewResult, ShopStatus } from '../types';

export const shopKeys = {
  list: (page: number) => ['shops', 'list', page] as const,
  detail: (id: string) => ['shops', 'detail', id] as const,
  owned: ['shops', 'mine'] as const,
  pending: (viewerId: string) => ['shops', 'pending', viewerId] as const,
};

export const shopApi = {
  list: (page: number) => apiRequest<Paged<Shop>>('get', `/shops?page=${page}`),
  get: (id: string) => apiRequest<Shop>('get', `/shops/${encodeURIComponent(id)}`),
  mine: () => apiRequest<OwnedShop[]>('get', '/shops/mine'),
  register: (input: ShopInput) => apiRequest<Shop>('post', '/shops', input),
  update: (id: string, fields: ShopInput) =>
    apiRequest<Shop>('patch', `/shops/${encodeURIComponent(id)}`, fields),
  approvals: (status: ShopStatus, page: number) =>
    apiRequest<Paged<ShopApprovalItem>>('get', `/shop-approvals?${new URLSearchParams({ status, page: String(page) })}`),
  approve: (id: string) => apiRequest<ShopReviewResult>('post', `/shop-approvals/${encodeURIComponent(id)}/approve`),
  reject: (id: string, reason: string) =>
    apiRequest<ShopReviewResult>('post', `/shop-approvals/${encodeURIComponent(id)}/reject`, { reason }),
  pending: () => apiRequest<Shop[]>('get', '/shops/pending'),
  review: (id: string, input: {
    status: 'ACTIVE' | 'REJECTED';
    expectedName: string;
    expectedDescription: string | null;
    note?: string;
  }) =>
    apiRequest<Shop>('patch', `/shops/${encodeURIComponent(id)}/review`, input),
};
