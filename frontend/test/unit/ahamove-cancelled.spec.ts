import {
  ahamoveRecreationsLeft,
  shipmentTrackingLabel,
} from '../../src/features/cart-order/components/order-status-timeline';

describe('nhãn vận đơn Ahamove khi chưa có mã', () => {
  const tracking = {
    trackingCode: null,
    provider: 'AHAMOVE_STAGING',
    dispatchStatus: 'FAILED',
    dispatchStartedAt: null,
    providerStatusAt: null,
    createdAt: '2026-12-21T07:29:00.000Z',
  } as const;

  const cancelled = (times: number) => [
    { source: 'SELLER', status: 'READY' } as const,
    ...Array.from({ length: times }, () => ({ source: 'AHAMOVE', status: 'READY' }) as const),
  ];

  it('phân biệt Ahamove hủy trước khi lấy hàng với tạo vận đơn lỗi', () => {
    expect(shipmentTrackingLabel(tracking, cancelled(1))).toBe('Ahamove đã hủy vận đơn thử, chờ tạo lại');
    expect(
      shipmentTrackingLabel({ ...tracking, dispatchStartedAt: '2026-12-21T07:30:00.000Z' }, cancelled(0)),
    ).toBe('Tạo vận đơn thử thất bại');
  });

  it('được tạo lại tối đa 3 lần; Ahamove hủy lần thứ 4 thì hết lượt', () => {
    expect([0, 1, 2, 3, 4, 5].map((times) => ahamoveRecreationsLeft(cancelled(times)))).toEqual([
      null, 3, 2, 1, 0, 0,
    ]);
    expect(shipmentTrackingLabel(tracking, cancelled(4))).toBe(
      'Ahamove đã hủy vận đơn thử, chờ chuyển cách giao',
    );
  });
});
