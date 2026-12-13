import { apiRequest } from '../../../shared/lib/api-client';
import type { MasterOrder, OrderSummary, PageResult, RefundSummary } from '../types';

export const ordersKey = ['shopping', 'orders'] as const;
export const orderApi = {
  list: (page: number) => apiRequest<PageResult<OrderSummary>>('get', `/orders?page=${page}`),
  get: (id: string) => apiRequest<MasterOrder>('get', `/orders/${id}`),
  /** UC-07: hủy toàn bộ khi mọi đơn con còn PROCESSING. */
  cancelOrder: (orderId: string, reason: string) =>
    apiRequest<{ orderId: string; status: 'CANCELLED' }>('post', `/orders/${orderId}/cancel`, { reason }),
  /** UC-07: hủy một đơn con khi còn PROCESSING. */
  cancelSubOrder: (orderId: string, subOrderId: string, reason: string) =>
    apiRequest<{ subOrderId: string; status: 'CANCELLED'; orderStatus: string; refund: RefundSummary | null }>(
      'post',
      `/orders/${orderId}/sub-orders/${subOrderId}/cancel`,
      { reason },
    ),
};
