import { buyerOrderSearch, subOrderSearch } from '../../src/modules/cart-order/orders/order-search';

/** Điều kiện tìm theo mã đơn / số điện thoại; null khi từ khóa chỉ được hiểu là tên. */
const orderCondition = (search: string) => {
  const [first] = subOrderSearch(search).OR as { masterOrder?: { recipientName?: unknown } }[];
  return first?.masterOrder?.recipientName ? null : first?.masterOrder;
};

describe('subOrderSearch — ô tìm kiếm màn Tiến độ giao hàng', () => {
  it('nhận mã GS-…, phần đầu mã đơn và số điện thoại', () => {
    expect(orderCondition('GS-54B2DE20')).toEqual({ id: { startsWith: '54b2de20' } });
    expect(orderCondition('54b2')).toEqual({ id: { startsWith: '54b2' } });
    expect(orderCondition('0901 234 567')).toEqual({ phone: { in: ['0901234567', '+84901234567'] } });
    expect(orderCondition('4567')).toEqual({ OR: [{ id: { startsWith: '4567' } }, { phone: { contains: '4567' } }] });
  });

  it('từ ngắn trùng ký tự hex ("da", "ca") và tên thường không bị hiểu là mã đơn', () => {
    for (const search of ['da', 'ca', 'Túi da', 'Nguyễn An', 'GS-']) expect(orderCondition(search)).toBeNull();
  });

  it('trang Đơn hàng của khách: từ thường chỉ tìm trong đơn con, mã đơn tìm thêm theo mã', () => {
    expect(buyerOrderSearch('túi da').OR).toEqual([
      { subOrders: { some: { OR: expect.arrayContaining([{ shopName: { contains: 'túi da' } }]) } } },
    ]);
    expect(buyerOrderSearch('GS-54B2DE20').OR).toContainEqual({ id: { startsWith: '54b2de20' } });
  });

  it('ký tự đại diện của LIKE được thoát', () => {
    expect(subOrderSearch('100%').OR).toContainEqual({ shopName: { contains: '100\\%' } });
  });
});
