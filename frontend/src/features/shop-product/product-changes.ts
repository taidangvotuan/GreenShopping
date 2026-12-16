import type { ProductInput, ProductUpdateInput } from './types';

/** Toàn bộ giá trị form sản phẩm sau khi chuẩn hóa — mốc so sánh lúc mở form hoặc lần lưu gần nhất. */
export type ProductSnapshot = Required<ProductInput>;

const sameImages = (a: string[], b: string[]) => a.length === b.length && a.every((url, index) => url === b[index]);

/**
 * GS-01: payload PATCH /seller/products/:id chỉ gồm trường đã sửa so với lúc mở form, nên lượt bán diễn ra
 * trong lúc form còn mở không bị ghi đè bởi số tồn cũ. Khi Seller chủ động sửa tồn, gửi kèm
 * expectedStock = số tồn lúc mở form để backend trả 409 nếu tồn đã đổi.
 */
export function productUpdatePayload(opened: ProductSnapshot, next: ProductSnapshot): ProductUpdateInput {
  const payload: ProductUpdateInput = {};
  if (next.name !== opened.name) payload.name = next.name;
  if (next.description !== opened.description) payload.description = next.description;
  if (next.price !== opened.price) payload.price = next.price;
  if (next.weightGrams !== opened.weightGrams) payload.weightGrams = next.weightGrams;
  if (next.categoryId !== opened.categoryId) payload.categoryId = next.categoryId;
  if (!sameImages(next.images, opened.images)) payload.images = next.images;
  if (next.stock !== opened.stock) {
    payload.stock = next.stock;
    payload.expectedStock = opened.stock;
  }
  return payload;
}
