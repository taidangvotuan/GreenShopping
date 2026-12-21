import type { Prisma } from '../../../generated/prisma/client';
import { escapeLike } from '../../shop-product/products/product-search.service';

/** Mã hiển thị GS-XXXXXXXX là 8 ký tự đầu UUID. Điện thoại lưu theo địa chỉ lúc đặt. */
export function orderSearch(search: string): Prisma.MasterOrderWhereInput {
  const phone = search.replace(/[\s().-]/g, '');
  if (/^(?:0|\+?84)\d{9}$/.test(phone)) {
    const number = phone.slice(-9);
    return { phone: { in: [`0${number}`, `+84${number}`] } };
  }
  const code = search.replace(/^GS-(?=[a-f\d])/i, '').toLowerCase();
  const byId = { id: { startsWith: escapeLike(code) } };
  return /^\+?\d+$/.test(phone) ? { OR: [byId, { phone: { contains: phone } }] } : byId;
}

/** GS-…, số điện thoại, hoặc ít nhất 4 ký tự đầu của mã đơn. Từ ngắn hơn ("da", "ca") là tên, không phải mã. */
const codeOrPhone = /^(?:GS-[a-f\d-]+|[+(]?\d[\d\s().-]*|[a-f\d-]{4,})$/i;

/** Tên shop, sản phẩm và mã vận đơn của đơn con. */
function subOrderText(search: string): Prisma.SubOrderWhereInput[] {
  const term = escapeLike(search);
  return [
    { shopName: { contains: term } },
    { items: { some: { productName: { contains: term } } } },
    // Mã mô phỏng SIM-<UUID> chứa chuỗi hex dài nên chỉ so từ đầu mã.
    { shipment: { trackingCode: { startsWith: term } } },
  ];
}

/** Tìm đơn con trong màn Tiến độ giao hàng. Mọi điều kiện chỉ thu hẹp phạm vi quyền của người xem, không mở rộng. */
export function subOrderSearch(search: string): Prisma.SubOrderWhereInput {
  return {
    OR: [
      ...(codeOrPhone.test(search) ? [{ masterOrder: orderSearch(search) }] : []),
      { masterOrder: { recipientName: { contains: escapeLike(search) } } },
      ...subOrderText(search),
    ],
  };
}

/** Tìm trong trang Đơn hàng của khách. Đơn tổng khớp khi có ít nhất một đơn con khớp; nơi gọi giữ điều kiện chủ đơn. */
export function buyerOrderSearch(search: string): Prisma.MasterOrderWhereInput {
  return {
    OR: [
      ...(codeOrPhone.test(search) ? [orderSearch(search)] : []),
      { subOrders: { some: { OR: subOrderText(search) } } },
    ],
  };
}
