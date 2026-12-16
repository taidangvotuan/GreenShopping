import { codAmounts } from '../../src/features/cart-order/cod-amounts';

/** GS-02: hai shop 100.000 ₫ và 60.000 ₫ → tổng ban đầu 160.000 ₫. */
const order = (method: 'COD' | 'MOCK' | 'VNPAY', status: string, amount: string | undefined) => ({
  grandTotal: '160000',
  payment: { method, status, amount } as never,
});

describe('codAmounts (GS-02)', () => {
  it('COD hủy shop 60.000 ₫ → tổng ban đầu, phần đã hủy và số còn phải thu', () => {
    expect(codAmounts(order('COD', 'PENDING', '100000'))).toEqual({
      original: 160_000,
      cancelled: 60_000,
      remaining: 100_000,
      remainingLabel: 'Còn phải thu',
    });
  });

  it('COD hủy hết → còn phải thu 0 ₫', () => {
    expect(codAmounts(order('COD', 'CANCELLED', '0'))).toEqual({
      original: 160_000,
      cancelled: 160_000,
      remaining: 0,
      remainingLabel: 'Còn phải thu',
    });
  });

  it('COD đã giao phần còn lại → dòng cuối là tiền thu khi nhận hàng, không còn "phải thu"', () => {
    for (const status of ['PENDING_MANUAL_RECONCILIATION', 'SUCCEEDED']) {
      expect(codAmounts(order('COD', status, '100000'))).toMatchObject({
        remaining: 100_000,
        remainingLabel: 'Thu khi nhận hàng',
      });
    }
  });

  it('COD chưa hủy phần nào → null (giữ một dòng tổng như cũ)', () => {
    expect(codAmounts(order('COD', 'PENDING', '160000'))).toBeNull();
  });

  it('thanh toán online → null: tiền đã trả đủ, phần hủy đi theo yêu cầu hoàn tiền', () => {
    expect(codAmounts(order('MOCK', 'SUCCEEDED', '160000'))).toBeNull();
    expect(codAmounts(order('VNPAY', 'SUCCEEDED', '160000'))).toBeNull();
  });

  it('thiếu payment hoặc amount (dữ liệu cũ trong bộ nhớ đệm) → null', () => {
    expect(codAmounts({ grandTotal: '160000', payment: null })).toBeNull();
    expect(codAmounts(order('COD', 'PENDING', undefined))).toBeNull();
  });
});
