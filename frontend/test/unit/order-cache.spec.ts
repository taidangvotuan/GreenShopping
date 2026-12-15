import { QueryClient } from '@tanstack/react-query';
import { refreshAfterOrderPlaced, refreshAfterPaymentResolved } from '../../src/features/cart-order/order-cache';
import { greenPointKey } from '../../src/features/green-coins/services/green-point-api';

/** GS-16: ví đã xem (100 điểm) còn trong bộ nhớ đệm khi khách đặt đơn dùng điểm hoặc được hoàn điểm. */
const balanceKey = [...greenPointKey, 'balance', 'user-1'];
const historyKey = [...greenPointKey, 'history', 1, undefined];

function walletSeen() {
  // gcTime vô hạn: không để lại hẹn giờ dọn cache sau khi test xong.
  const cache = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  cache.setQueryData(balanceKey, { balance: '100' });
  cache.setQueryData(historyKey, { items: [] });
  return cache;
}

describe('làm mới ví Green Coins sau thao tác đổi số dư (GS-16)', () => {
  it.each([
    ['đặt đơn có dùng điểm', refreshAfterOrderPlaced],
    ['thanh toán online thất bại / hết hạn / hủy → hoàn điểm', refreshAfterPaymentResolved],
  ])('%s → số dư và lịch sử điểm bị đánh dấu cũ để tải lại', async (_, refresh) => {
    const cache = walletSeen();
    await refresh(cache);
    expect(cache.getQueryState(balanceKey)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(historyKey)?.isInvalidated).toBe(true);
    cache.clear();
  });
});
