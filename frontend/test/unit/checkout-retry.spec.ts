import { restoreCheckoutChoices, retryCheckoutHref } from '../../src/features/cart-order/checkout-retry';
import type { PackagingOption, SavedAddress } from '../../src/features/cart-order/types';

/** GS-05: đơn MOCK thất bại — địa chỉ B nhập tay, shop A bao bì tái sử dụng + giao xanh, shop B bao bì mặc định. */
const addressB = {
  recipientName: 'Người nhận B',
  phone: '0912345678',
  province: 'Hà Nội',
  ward: 'Phường Láng',
  addressLine: '12 Chùa Láng',
};
const failedOrder = {
  id: 'order-1',
  voucherCode: 'GREEN50',
  pointsUsed: 20,
  ...addressB,
  subOrders: [
    {
      shopId: 'shop-a',
      shopName: 'Shop A',
      shippingMethod: 'GREEN' as const,
      packagingOptionId: 'pack-reuse',
      items: [{ productId: 'p1', quantity: 1, sourceCartItemId: 'ci-1' }],
    },
    {
      shopId: 'shop-b',
      shopName: 'Shop B',
      shippingMethod: 'STANDARD' as const,
      packagingOptionId: 'pack-default',
      items: [{ productId: 'p2', quantity: 2, sourceCartItemId: 'ci-2' }],
    },
  ],
};
const savedA: SavedAddress = {
  id: 'addr-a',
  isDefault: true,
  recipientName: 'Người nhận A',
  phone: '0987654321',
  province: 'TP Hồ Chí Minh',
  ward: 'Phường Bến Thành',
  addressLine: '01 Lê Lợi',
};
const option = (id: string, isDefault: boolean): PackagingOption => ({
  id,
  code: id,
  name: id,
  description: null,
  emissionGrams: 10,
  isEco: !isDefault,
  isDefault,
  sortOrder: 0,
});
const packaging = [option('pack-default', true), option('pack-reuse', false)];

describe('retryCheckoutHref (GS-05)', () => {
  it('mang mã đơn trước để checkout tự đọc lại lựa chọn, không đưa dữ liệu cá nhân lên URL', () => {
    const href = retryCheckoutHref(failedOrder);
    const url = new URL(href, 'https://shop.test');
    expect(url.pathname).toBe('/checkout');
    expect(url.searchParams.get('retry')).toBe('order-1');
    expect(url.searchParams.getAll('item')).toEqual(['ci-1', 'ci-2']);
    expect(url.searchParams.get('voucher')).toBe('GREEN50');
    expect(url.searchParams.get('points')).toBe('20');
    expect(url.searchParams.getAll('greenShop')).toEqual(['shop-a']);
    for (const value of Object.values(addressB)) expect(decodeURIComponent(href)).not.toContain(value);
  });

  it('đơn Mua ngay (không có dòng giỏ) vẫn mang sản phẩm, số lượng và mã đơn trước', () => {
    const buyNow = {
      ...failedOrder,
      subOrders: [{ ...failedOrder.subOrders[1], items: [{ productId: 'p2', quantity: 2, sourceCartItemId: null }] }],
    };
    const url = new URL(retryCheckoutHref(buyNow), 'https://shop.test');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ product: 'p2', quantity: '2', retry: 'order-1' });
  });

  it('không dựng lại được sản phẩm → về giỏ hàng', () => {
    const items = [{ productId: 'p1', quantity: 1, sourceCartItemId: null }, { productId: 'p2', quantity: 1 }];
    expect(retryCheckoutHref({ ...failedOrder, subOrders: [{ ...failedOrder.subOrders[0], items }] })).toBe('/cart');
  });
});

describe('restoreCheckoutChoices (GS-05)', () => {
  it('địa chỉ B nhập tay không có trong sổ địa chỉ → chọn "Nhập địa chỉ khác" và điền sẵn B', () => {
    expect(restoreCheckoutChoices(failedOrder, [savedA], packaging)).toEqual({
      addressId: '',
      manualAddress: addressB,
      packagingSelections: [{ shopId: 'shop-a', packagingOptionId: 'pack-reuse' }],
      droppedPackaging: [],
    });
  });

  it('địa chỉ trùng một địa chỉ đã lưu (khác khoảng trắng) → chọn lại đúng địa chỉ đó', () => {
    const savedB: SavedAddress = { ...addressB, id: 'addr-b', isDefault: false, addressLine: ' 12 Chùa Láng ' };
    expect(restoreCheckoutChoices(failedOrder, [savedA, savedB], packaging)).toMatchObject({
      addressId: 'addr-b',
      manualAddress: null,
    });
  });

  it('bao bì của đơn trước đã ngừng áp dụng → bỏ khỏi lựa chọn và báo shop cần chọn lại', () => {
    expect(restoreCheckoutChoices(failedOrder, [savedA], [option('pack-default', true)])).toMatchObject({
      packagingSelections: [],
      droppedPackaging: ['Shop A'],
    });
  });
});
