import {
  paymentDisplayStatus,
  paymentStatusLabel,
} from '../../src/features/cart-order/components/order-status-timeline';

/**
 * COD-01: màn khách truyền tổng ban đầu của đơn (grandTotal) vào nhãn thanh toán; đơn COD đã hủy hết
 * phần có phí thì giao dịch còn thu 0 ₫ (payment.amount, GS-02) dù grandTotal vẫn là 40.000 ₫.
 */
describe('nhãn thanh toán COD theo số còn phải thu (COD-01)', () => {
  const settled = { method: 'COD', status: 'SUCCEEDED', codReconciledAt: null, amount: '0' } as const;

  it('còn thu 0 ₫ sau khi giao → "Không cần thu COD", không hiện "Chờ đối soát"', () => {
    expect(paymentDisplayStatus(settled, 40_000)).toBe('SUCCEEDED');
    expect(paymentStatusLabel(settled, 40_000)).toBe('Không cần thu COD');
  });

  it('COD cũ SUCCEEDED khi giao, còn thu 40.000 ₫, chưa đối soát → vẫn "Chờ đối soát"', () => {
    const legacy = { ...settled, amount: '40000' };
    expect(paymentDisplayStatus(legacy, 40_000)).toBe('PENDING_MANUAL_RECONCILIATION');
    expect(paymentStatusLabel(legacy, 40_000)).toBe('Chờ đối soát');
  });

  it('đã đối soát, còn thu 40.000 ₫ → "Đã đối soát COD"', () => {
    const reconciled = { ...settled, amount: '40000', codReconciledAt: '2026-12-15T03:00:00.000Z' };
    expect(paymentStatusLabel(reconciled, 40_000)).toBe('Đã đối soát COD');
  });
});
