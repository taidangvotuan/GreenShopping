import { apiRequest } from '../../../shared/lib/api-client';
import { toApiQuery } from '../filter-params';
import type { FavoriteResponse, FilterParams, ProductDetail, ProductListResponse } from '../types';

export const productApi = {
  /** Guest hoặc Customer (axios tự gắn Bearer JWT nếu có) — có JWT thì backend trả kèm isFavorited. */
  list: (params: FilterParams) => apiRequest<ProductListResponse>('get', `/products${toApiQuery(params)}`),
  get: (id: string) => apiRequest<ProductDetail>('get', `/products/${id}`),
  /** Chỉ Customer: thả tim nếu chưa thích, bỏ tim nếu đã thích. */
  toggleFavorite: (id: string) => apiRequest<FavoriteResponse>('post', `/products/${id}/favorite`),
};
