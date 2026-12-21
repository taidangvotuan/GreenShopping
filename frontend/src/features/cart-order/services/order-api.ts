import { apiRequest } from '../../../shared/lib/api-client';
import type { Paged } from '../../shop-product/types';
import type {
  ManagedOrder,
  ManagedOrderParams,
  MasterOrder,
  OrderSummary,
  PageResult,
  RefundSummary,
} from '../types';

export const ordersKey = ['shopping', 'orders'] as const;
export const orderApi = {
  list: (page: number, search: string) =>
    apiRequest<PageResult<OrderSummary>>(
      'get',
      `/orders?${new URLSearchParams({ page: String(page), ...(search && { search }) })}`,
    ),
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

/** UC-21 — tra cứu toàn sàn, tách khỏi đơn riêng của người mua. */
export const managedOrdersKey = ['manage-orders'] as const;
export const managedOrderApi = {
  list: (params: ManagedOrderParams) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== '') query.set(key, String(value));
    }
    return apiRequest<Paged<ManagedOrder>>('get', `/orders/manage?${query}`);
  },
  get: (id: string) => apiRequest<MasterOrder>('get', `/orders/manage/${encodeURIComponent(id)}`),
};
