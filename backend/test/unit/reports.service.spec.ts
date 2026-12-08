import { summarizeReport, type ReportSubOrder } from '../../src/modules/reports/reports.service';

const NOW = new Date('2026-12-14T05:00:00.000Z'); // 12:00 giờ Việt Nam

const row = (overrides: Partial<ReportSubOrder>): ReportSubOrder => ({
  masterOrderId: 'order-1',
  createdAt: new Date('2026-12-14T02:00:00.000Z'),
  status: 'PROCESSING',
  shippingMethod: 'STANDARD',
  ecoPackaging: false,
  grandTotal: 100_000,
  carbon: { totalGrams: 300, savedGrams: 0, baselineGrams: 300 },
  ...overrides,
});

describe('summarizeReport — UC-14', () => {
  const rows = [
    row({}),
    row({
      shippingMethod: 'GREEN',
      ecoPackaging: true,
      status: 'DELIVERED',
      carbon: { totalGrams: 100, savedGrams: 200, baselineGrams: 300 },
    }),
    row({ masterOrderId: 'order-2', createdAt: new Date('2026-12-12T20:00:00.000Z'), carbon: null }),
  ];
  const result = summarizeReport(
    rows,
    [
      { type: 'EARN', points: 42 },
      { type: 'EARN', points: 8 },
      { type: 'SPEND', points: -100 },
      { type: 'REFUND', points: 15 },
    ],
    14,
    NOW,
  );

  it('đếm đơn tổng riêng biệt, doanh thu đã giao và tổng giá trị đơn hiệu lực', () => {
    expect(result).toMatchObject({
      orders: 2,
      subOrders: 3,
      deliveredSubOrders: 1,
      gmv: 300_000,
      deliveredRevenue: 100_000,
    });
  });

  it('CO2e chỉ cộng đơn con có snapshot, tỷ lệ tiết kiệm so với mốc', () => {
    expect(result.co2e).toEqual({
      totalGrams: 400,
      savedGrams: 200,
      baselineGrams: 600,
      coveredSubOrders: 2,
      savedPercent: 33.3,
    });
  });

  it('% giao xanh và % bao bì xanh trên số đơn con hiệu lực', () => {
    expect(result.greenShippingRate).toBe(33.3);
    expect(result.ecoPackagingRate).toBe(33.3);
  });

  it('điểm đã phát/đã tiêu/đã hoàn lấy từ sổ cái', () => {
    expect(result.points).toEqual({ issued: 50, spent: 100, refunded: 15, revoked: 0 });
  });

  it('chuỗi theo ngày đủ 14 ngày, gom theo giờ Việt Nam (20:00Z ngày 12 = ngày 13 ở VN)', () => {
    expect(result.daily).toHaveLength(14);
    expect(result.period).toMatchObject({ from: '2026-12-01', to: '2026-12-14' });
    expect(result.daily.find((point) => point.date === '2026-12-13')).toMatchObject({ orders: 1, subOrders: 1 });
    expect(result.daily.at(-1)).toMatchObject({
      date: '2026-12-14',
      orders: 1,
      subOrders: 2,
      greenSubOrders: 1,
      co2eGrams: 400,
      savedGrams: 200,
    });
  });

  it('không có dữ liệu → các tỷ lệ bằng 0, không chia cho 0', () => {
    const empty = summarizeReport([], [], 7, NOW);
    expect(empty).toMatchObject({ orders: 0, greenShippingRate: 0, co2e: { savedPercent: 0 } });
    expect(empty.daily).toHaveLength(7);
  });
});
