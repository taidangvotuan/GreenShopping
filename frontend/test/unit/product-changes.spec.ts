import { productUpdatePayload, type ProductSnapshot } from '../../src/features/shop-product/product-changes';

/** GS-01: Seller mở form khi tồn 10; trong lúc form còn mở, khách mua 2 nên DB chỉ còn 8. */
const opened: ProductSnapshot = {
  name: 'Bình nước thủy tinh tái chế 500ml',
  description: 'Mô tả cũ',
  price: 189_000,
  stock: 10,
  weightGrams: 450,
  categoryId: 'c0a80000-0000-4000-8000-000000000001',
  images: ['/shopping/bottle.png', '/shopping/bottle-2.png'],
};

describe('productUpdatePayload (GS-01)', () => {
  it('chỉ sửa mô tả → chỉ gửi description, không gửi lại số tồn lúc mở form', () => {
    expect(productUpdatePayload(opened, { ...opened, description: 'Mô tả mới' })).toEqual({
      description: 'Mô tả mới',
    });
  });

  it('chủ động sửa tồn → gửi stock kèm expectedStock là số tồn lúc mở form', () => {
    expect(productUpdatePayload(opened, { ...opened, stock: 15 })).toEqual({ stock: 15, expectedStock: 10 });
  });

  it('đổi thứ tự ảnh và bỏ danh mục → chỉ gửi hai trường đó', () => {
    const images = [...opened.images].reverse();
    expect(productUpdatePayload(opened, { ...opened, images, categoryId: null })).toEqual({
      images,
      categoryId: null,
    });
  });

  it('xóa khối lượng (null) cũng là một thay đổi', () => {
    expect(productUpdatePayload(opened, { ...opened, weightGrams: null })).toEqual({ weightGrams: null });
  });

  it('không đổi gì (kể cả mảng ảnh mới cùng nội dung) → payload rỗng', () => {
    expect(productUpdatePayload(opened, { ...opened, images: [...opened.images] })).toEqual({});
  });
});
