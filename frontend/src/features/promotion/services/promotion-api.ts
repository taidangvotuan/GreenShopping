import { apiRequest } from '../../../shared/lib/api-client';
import type { AvailablePromotion, Promotion, PromotionInput } from '../types';

export const promotionsKey = ['shopping', 'promotions'] as const;

export const promotionApi = {
  list: (personalized: boolean) =>
    apiRequest<AvailablePromotion[]>('get', personalized ? '/promotions/me' : '/promotions'),
  manage: () => apiRequest<Promotion[]>('get', '/promotions/manage'),
  save: (input: PromotionInput, id?: string) =>
    apiRequest<Promotion>(id ? 'put' : 'post', id ? `/promotions/${id}` : '/promotions', input),
};
