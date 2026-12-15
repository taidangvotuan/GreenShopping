import type { SubOrderStatus } from '../../src/generated/prisma/client';
import {
  deliveryAttemptViolation,
  MAX_DELIVERY_ATTEMPTS,
  nextAttemptCount,
  rollUpOrder,
  shipmentTransitions,
} from '../../src/modules/cart-order/sub-orders/sub-order.fsm';

describe('shipmentTransitions — các mốc giao hàng hợp lệ', () => {
  it.each<[SubOrderStatus, SubOrderStatus[]]>([
    ['PROCESSING', ['READY', 'CANCELLED']],
    ['READY', ['IN_TRANSIT']],
    ['IN_TRANSIT', ['OUT_FOR_DELIVERY', 'DELIVERY_FAILED']],
    ['OUT_FOR_DELIVERY', ['DELIVERED', 'DELIVERY_FAILED']],
    ['DELIVERY_FAILED', ['IN_TRANSIT', 'CANCELLED']],
  ])('%s → %j', (from, to) => {
    expect(shipmentTransitions[from]).toEqual(to);
  });

  it.each<SubOrderStatus>(['AWAITING_PAYMENT', 'DELIVERED', 'CANCELLED'])(
    '%s không có bước chuyển nào (chưa thanh toán hoặc đã kết thúc)',
    (status) => {
      expect(shipmentTransitions[status]).toEqual([]);
    },
  );

  it('không cho nhảy cóc từ PROCESSING sang DELIVERED', () => {
    expect(shipmentTransitions.PROCESSING).not.toContain('DELIVERED');
  });
});

describe('Giới hạn giao lại (UC-12)', () => {
  it('tối đa 2 lần giao thất bại', () => {
    expect(MAX_DELIVERY_ATTEMPTS).toBe(2);
  });

  it('chỉ tăng số lần thất bại khi đơn con vào DELIVERY_FAILED', () => {
    expect(nextAttemptCount(0, 'DELIVERY_FAILED')).toBe(1);
    expect(nextAttemptCount(1, 'DELIVERY_FAILED')).toBe(2);
    expect(nextAttemptCount(1, 'IN_TRANSIT')).toBe(1);
    expect(nextAttemptCount(1, 'DELIVERED')).toBe(1);
  });

  it('còn lượt thì được giao lại', () => {
    expect(deliveryAttemptViolation('DELIVERY_FAILED', 'IN_TRANSIT', 1)).toBeNull();
  });

  it('hết lượt thì chặn giao lại nhưng vẫn cho hủy, hoàn hàng về shop', () => {
    expect(deliveryAttemptViolation('DELIVERY_FAILED', 'IN_TRANSIT', 2)).toMatch(/2 lần.*hủy/);
    expect(deliveryAttemptViolation('DELIVERY_FAILED', 'CANCELLED', 2)).toBeNull();
  });

  it('không ảnh hưởng các bước chuyển khác', () => {
    expect(deliveryAttemptViolation('IN_TRANSIT', 'OUT_FOR_DELIVERY', 2)).toBeNull();
  });
});

describe('rollUpOrder — trạng thái đơn tổng từ các đơn con', () => {
  it.each<[SubOrderStatus[], string]>([
    [['DELIVERED', 'DELIVERED'], 'COMPLETED'],
    [['DELIVERED', 'DELIVERY_FAILED'], 'DELIVERY_ISSUE'],
    [['DELIVERED', 'PROCESSING'], 'SHIPPING'],
    [['IN_TRANSIT', 'READY'], 'SHIPPING'],
    [['PROCESSING', 'READY'], 'PROCESSING'],
    [[], 'PROCESSING'],
  ])('%j → %s', (statuses, expected) => {
    expect(rollUpOrder(statuses)).toBe(expected);
  });

  it.each<[SubOrderStatus[], string]>([
    // Lỗ hổng được nêu trong phản biện: 1 đơn con hủy + 1 đơn con đã giao từng kẹt ở SHIPPING.
    [['CANCELLED', 'DELIVERED'], 'COMPLETED'],
    [['DELIVERED', 'CANCELLED', 'DELIVERED'], 'COMPLETED'],
    [['CANCELLED', 'PROCESSING'], 'PROCESSING'],
    [['CANCELLED', 'IN_TRANSIT'], 'SHIPPING'],
    [['CANCELLED', 'DELIVERY_FAILED'], 'DELIVERY_ISSUE'],
    [['CANCELLED', 'CANCELLED'], 'CANCELLED'],
  ])('bỏ qua đơn con đã hủy: %j → %s', (statuses, expected) => {
    expect(rollUpOrder(statuses)).toBe(expected);
  });
});
