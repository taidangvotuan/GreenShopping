import type { QueryClient } from '@tanstack/react-query';
import { greenPointKey } from '../green-coins/services/green-point-api';
import { notificationsKey } from '../notifications/services/notification-api';
import { promotionsKey } from '../promotion/services/promotion-api';
import { cartKey } from './services/cart-api';
import { quoteKey } from './services/checkout-api';
import { ordersKey } from './services/order-api';

/** Đặt đơn thành công ở checkout (GS-16: đơn có thể đã trừ Điểm xanh). */
export function refreshAfterOrderPlaced(cache: QueryClient) {
  return Promise.all([
    cache.invalidateQueries({ queryKey: cartKey }),
    cache.invalidateQueries({ queryKey: ordersKey }),
    cache.invalidateQueries({ queryKey: quoteKey, refetchType: 'none' }),
    cache.invalidateQueries({ queryKey: promotionsKey, refetchType: 'none' }),
    cache.invalidateQueries({ queryKey: ['products'] }),
    cache.invalidateQueries({ queryKey: greenPointKey }),
    cache.invalidateQueries({ queryKey: notificationsKey }),
  ]);
}

/** Thanh toán online (MOCK/VNPAY) đã có kết quả (GS-16: thất bại / hết hạn thì đã hoàn Điểm xanh). */
export function refreshAfterPaymentResolved(cache: QueryClient) {
  return Promise.all([
    cache.invalidateQueries({ queryKey: ordersKey }),
    cache.invalidateQueries({ queryKey: cartKey }),
    cache.invalidateQueries({ queryKey: quoteKey }),
    cache.invalidateQueries({ queryKey: promotionsKey }),
    cache.invalidateQueries({ queryKey: ['products'] }),
    cache.invalidateQueries({ queryKey: greenPointKey }),
    cache.invalidateQueries({ queryKey: notificationsKey }),
  ]);
}
