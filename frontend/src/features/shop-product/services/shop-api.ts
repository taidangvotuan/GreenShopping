import { apiRequest } from '../../../shared/lib/api-client';
import type { Shop, ShopFields } from '../types';

export const shopKeys = {
  detail: (id: string) => ['shops', 'detail', id] as const,
  owned: ['shops', 'mine'] as const,
  mine: (viewerId: string) => [...shopKeys.owned, viewerId] as const,
  pending: (viewerId: string) => ['shops', 'pending', viewerId] as const,
};

export const shopApi = {
  get: (id: string) => apiRequest<Shop>('get', `/shops/${encodeURIComponent(id)}`),
  mine: () => apiRequest<Shop[]>('get', '/shops/mine'),
  create: (fields: ShopFields) => apiRequest<Shop>('post', '/shops', fields),
  update: (id: string, fields: ShopFields) =>
    apiRequest<Shop>('patch', `/shops/${encodeURIComponent(id)}`, fields),
  pending: () => apiRequest<Shop[]>('get', '/shops/pending'),
  review: (id: string, input: {
    status: 'ACTIVE' | 'REJECTED';
    expectedName: string;
    expectedDescription: string | null;
    note?: string;
  }) =>
    apiRequest<Shop>('patch', `/shops/${encodeURIComponent(id)}/review`, input),
};
