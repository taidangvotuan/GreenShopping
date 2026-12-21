import { matchesSearch } from '../../src/shared/utils/search.util';

describe('matchesSearch', () => {
  it('không phân biệt dấu, chữ đ và hoa/thường', () => {
    expect(matchesSearch('go tre', 'Bàn chải Gỗ Tre')).toBe(true);
    expect(matchesSearch('ĐỒ DA', 'Đồ da thuộc')).toBe(true);
    expect(matchesSearch('do da', 'Đồ da thuộc')).toBe(true);
    // Chuỗi nhập từ macOS ở dạng tổ hợp (NFD) vẫn khớp dữ liệu dạng dựng sẵn (NFC)
    expect(matchesSearch('Mộc'.normalize('NFD'), 'Mộc Living'.normalize('NFC'))).toBe(true);
  });

  it('ô trống hiện tất cả; khớp một trường bất kỳ; bỏ qua trường trống', () => {
    expect(matchesSearch('   ', null)).toBe(true);
    expect(matchesSearch('hà nội', 'Shop A', null, 'Hà Nội')).toBe(true);
    expect(matchesSearch('huế', 'Shop A', null, undefined)).toBe(false);
  });
});
