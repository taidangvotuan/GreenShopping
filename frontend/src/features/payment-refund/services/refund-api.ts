import { apiRequest } from '../../../shared/lib/api-client';
import type { ManagedRefund, PageResult, RefundStatus } from '../../cart-order/types';

export const refundsKey = ['manage-refunds'] as const;
export const refundApi = {
  list: (page: number, status: RefundStatus | '') =>
    apiRequest<PageResult<ManagedRefund>>('get', `/refunds?page=${page}${status ? `&status=${status}` : ''}`),
  complete: (id: string, note: string) =>
    apiRequest<ManagedRefund>('patch', `/refunds/${id}/complete`, note ? { note } : {}),
};
