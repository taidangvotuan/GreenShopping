import { ahamoveFallbackOpen } from '../../src/features/shipment-carbon/ahamove-fallback';

/** Giờ Việt Nam ngày 15/12/2026. */
const at = (time: string) => `2026-12-15T${time}:00.000+07:00`;
const observed = (time: string) => Date.parse(at(time));

/** GS-07: người bán xác nhận READY lúc 10:00; Ahamove báo ACCEPTED lúc 10:55 (trạng thái nội bộ vẫn READY). */
const accepted = {
  status: 'READY' as const,
  shipment: {
    provider: 'AHAMOVE_STAGING' as const,
    dispatchStatus: 'CREATED' as const,
    createdAt: at('10:00'),
    providerStatusAt: at('10:55'),
  },
  history: [{ createdAt: at('10:00') }],
};

describe('nút chuyển giao mô phỏng tính từ mốc tiến độ mới nhất của hãng (GS-07)', () => {
  it('READY 10:00, ACCEPTED 10:55 → 11:00 và 11:54:59 còn khóa', () => {
    expect(ahamoveFallbackOpen(accepted, observed('11:00'))).toBe(false);
    expect(ahamoveFallbackOpen(accepted, Date.parse(at('11:55')) - 1_000)).toBe(false);
  });

  it('READY 10:00, ACCEPTED 10:55 → mở từ 11:55', () => {
    expect(ahamoveFallbackOpen(accepted, observed('11:55'))).toBe(true);
  });

  it('chưa có tin nào của hãng → vẫn tính từ mốc READY 10:00 (mở lúc 11:00)', () => {
    const silent = { ...accepted, shipment: { ...accepted.shipment, providerStatusAt: null } };
    expect(ahamoveFallbackOpen(silent, observed('10:59'))).toBe(false);
    expect(ahamoveFallbackOpen(silent, observed('11:00'))).toBe(true);
  });

  it('giao thất bại hoặc tạo vận đơn lỗi → mở ngay; vận đơn mô phỏng → không bao giờ', () => {
    expect(ahamoveFallbackOpen({ ...accepted, status: 'DELIVERY_FAILED' }, observed('10:56'))).toBe(true);
    const failed = { ...accepted, shipment: { ...accepted.shipment, dispatchStatus: 'FAILED' as const } };
    expect(ahamoveFallbackOpen(failed, observed('10:56'))).toBe(true);
    const simulated = { ...accepted, shipment: { ...accepted.shipment, provider: 'SIMULATION' as const } };
    expect(ahamoveFallbackOpen(simulated, observed('13:00'))).toBe(false);
  });
});
