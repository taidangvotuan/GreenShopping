import type { DeliveryAddress, PackagingOption, PackagingSelection, SavedAddress, ShippingMethod } from './types';

interface RetrySource {
  id: string;
  voucherCode: string | null;
  pointsUsed: number;
  subOrders: {
    shopId: string;
    shippingMethod: ShippingMethod;
    items: { productId: string; quantity: number; sourceCartItemId?: string | null }[];
  }[];
}

/**
 * Link "Thanh toán lại" sau thanh toán thất bại: tạo đơn mới với cùng sản phẩm và ưu đãi.
 * GS-05: thêm `retry` = mã đơn trước; địa chỉ và bao bì KHÔNG đi qua URL mà được checkout đọc lại bằng API
 * đơn hàng của tài khoản (GET /orders/:id chỉ trả đơn của chính khách).
 */
export function retryCheckoutHref(order: RetrySource): string {
  const items = order.subOrders.flatMap((shop) => shop.items);
  const retry = new URLSearchParams();
  for (const item of items) {
    if (item.sourceCartItemId) retry.append('item', item.sourceCartItemId);
  }
  if (!retry.has('item') && items.length === 1) {
    retry.set('product', items[0].productId);
    retry.set('quantity', String(items[0].quantity));
  }
  if (order.voucherCode) retry.set('voucher', order.voucherCode);
  if (order.pointsUsed) retry.set('points', String(order.pointsUsed));
  for (const subOrder of order.subOrders) {
    if (subOrder.shippingMethod === 'GREEN') retry.append('greenShop', subOrder.shopId);
  }
  retry.set('retry', order.id);
  return retry.has('item') || retry.has('product') ? `/checkout?${retry}` : '/cart';
}

/** Lựa chọn của đơn trước dùng làm giá trị ban đầu cho checkout thử lại (GS-05). */
export interface RestoredChoices {
  /** id địa chỉ đã lưu trùng địa chỉ đơn trước; '' = "Nhập địa chỉ khác" với manualAddress điền sẵn. */
  addressId: string;
  manualAddress: DeliveryAddress | null;
  /** Chỉ bao bì khác mặc định, như khi khách tự chọn trên checkout. */
  packagingSelections: PackagingSelection[];
  /** Tên shop có bao bì của đơn trước đã ngừng áp dụng → khách cần chọn lại. */
  droppedPackaging: string[];
}

const ADDRESS_FIELDS = ['recipientName', 'phone', 'province', 'ward', 'addressLine'] as const;

export function restoreCheckoutChoices(
  previous: DeliveryAddress & {
    subOrders: { shopId: string; shopName: string; packagingOptionId?: string | null }[];
  },
  saved: SavedAddress[],
  packaging: PackagingOption[],
): RestoredChoices {
  const manualAddress = Object.fromEntries(
    ADDRESS_FIELDS.map((field) => [field, previous[field]]),
  ) as unknown as DeliveryAddress;
  const match = saved.find((address) =>
    ADDRESS_FIELDS.every((field) => address[field].trim() === previous[field].trim()),
  );
  const options = new Map(packaging.map((option) => [option.id, option]));
  const packagingSelections: PackagingSelection[] = [];
  const droppedPackaging: string[] = [];
  for (const { shopId, shopName, packagingOptionId } of previous.subOrders) {
    if (!packagingOptionId) continue;
    const option = options.get(packagingOptionId);
    if (!option) droppedPackaging.push(shopName);
    else if (!option.isDefault) packagingSelections.push({ shopId, packagingOptionId });
  }
  return {
    addressId: match?.id ?? '',
    manualAddress: match ? null : manualAddress,
    packagingSelections,
    droppedPackaging,
  };
}
