import { freeImageRows, imageUploadBlock } from '../../src/features/shop-product/image-uploads';

/**
 * GS-10: form sản phẩm chỉ cho lưu khi đã biết kết quả từng ảnh tải từ máy. Ảnh đang tải, hoặc ảnh lỗi chưa
 * được thử lại / bỏ có chủ đích, đều khóa nút Lưu.
 */
describe('khóa Lưu theo trạng thái tải ảnh (GS-10)', () => {
  it('không có ảnh đang tải hay lỗi → cho lưu', () => {
    expect(imageUploadBlock({ uploading: 0, failed: 0 })).toBeNull();
  });

  it('còn ảnh đang tải (thay ảnh cũ hoặc chọn nhiều ảnh) → khóa', () => {
    expect(imageUploadBlock({ uploading: 1, failed: 0 })).toMatch(/Đang tải 1 ảnh/);
    expect(imageUploadBlock({ uploading: 3, failed: 1 })).toMatch(/Đang tải 3 ảnh/);
  });

  it('có ảnh lỗi chưa thử lại hay bỏ → khóa', () => {
    expect(imageUploadBlock({ uploading: 0, failed: 2 })).toMatch(/2 ảnh tải lỗi/);
  });
});

describe('chọn nhiều ảnh không ghi đè dòng đang tải (GS-10)', () => {
  it('dòng trống đang tải ảnh riêng không nhận ảnh từ "chọn nhiều ảnh"', () => {
    const urls = ['/api/product-images/a', '', '', 'https://example.com/b.png'];
    const ids = ['r0', 'r1', 'r2', 'r3'];
    expect(freeImageRows(urls, ids, new Set(['r1']))).toEqual([2]);
    expect(freeImageRows(urls, ids, new Set())).toEqual([1, 2]);
  });

  it('dòng chỉ có khoảng trắng vẫn là dòng trống', () => {
    expect(freeImageRows(['  '], ['r0'], new Set())).toEqual([0]);
  });
});
