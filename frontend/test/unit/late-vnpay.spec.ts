import { lateVnpayCase } from '../../src/features/payment-refund/late-vnpay';

/**
 * GS-06: trang Quản lý thanh toán hiện "Xác nhận đến muộn, cần đối soát" cho mọi giao dịch có mã VNPAY mà
 * không thành công, kể cả khi Admin đã xử lý xong. Sau khi Admin ghi nhận, mở lại trang phải thấy trạng thái
 * đã xử lý thay cho cảnh báo.
 */
describe('ca VNPAY xác nhận muộn trên trang quản lý thanh toán (GS-06)', () => {
  const late = {
    method: 'VNPAY',
    status: 'EXPIRED',
    vnpayTransactionNo: '14000001',
    lateResolution: null,
  } as const;

  it('VNPAY báo thành công sau khi đơn hết hạn, chưa xử lý → cảnh báo còn mở', () => {
    expect(lateVnpayCase(late)).toBe('open');
    expect(lateVnpayCase({ ...late, status: 'CANCELLED' })).toBe('open');
  });

  it('Admin đã ghi nhận kết quả → chuyển sang đã xử lý, không còn cảnh báo', () => {
    expect(lateVnpayCase({ ...late, lateResolution: 'REFUNDED' })).toBe('resolved');
    expect(lateVnpayCase({ ...late, status: 'CANCELLED', lateResolution: 'NOT_CHARGED' })).toBe('resolved');
  });

  it('giao dịch thành công bình thường, chưa có mã VNPAY hoặc không phải VNPAY → không phải ca muộn', () => {
    expect(lateVnpayCase({ ...late, status: 'SUCCEEDED' })).toBe('none');
    expect(lateVnpayCase({ ...late, vnpayTransactionNo: null })).toBe('none');
    expect(lateVnpayCase({ ...late, method: 'COD', vnpayTransactionNo: null })).toBe('none');
  });
});
