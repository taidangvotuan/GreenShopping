import { NotFoundException } from '@nestjs/common';
import { ProductsService } from '../../src/modules/shop-product/products/products.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const USER_ID = '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11';
const PRODUCT_ID = '1f6cf027-8a54-498a-89e9-f0fdc6e4b236';

function setup({ favorited = false, publicProduct = true, count = 10 } = {}) {
  const tx = {
    $queryRaw: jest.fn(),
    product: {
      findFirst: jest.fn().mockResolvedValue(publicProduct ? { id: PRODUCT_ID } : null),
      update: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ favoriteCount: count }),
    },
    productFavorite: {
      deleteMany: jest.fn().mockResolvedValue({ count: favorited ? 1 : 0 }),
      create: jest.fn(),
    },
  };
  const db = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
  return { tx, service: new ProductsService(db as unknown as PrismaService) };
}

describe('ProductsService.toggleFavorite', () => {
  it('chưa thích → khóa user trước, tạo bản ghi, tăng bộ đếm, trả isFavorited = true', async () => {
    const { tx, service } = setup({ count: 11 });

    await expect(service.toggleFavorite(USER_ID, PRODUCT_ID)).resolves.toEqual({
      productId: PRODUCT_ID,
      isFavorited: true,
      favoriteCount: 11,
    });
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.product.findFirst.mock.invocationCallOrder[0],
    );
    expect(tx.product.findFirst).toHaveBeenCalledWith({
      where: { id: PRODUCT_ID, status: 'ACTIVE', shop: { status: 'ACTIVE' } },
      select: { id: true },
    });
    expect(tx.productFavorite.create).toHaveBeenCalledWith({
      data: { userId: USER_ID, productId: PRODUCT_ID },
    });
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: PRODUCT_ID },
      data: { favoriteCount: { increment: 1 } },
    });
    expect(tx.product.updateMany).not.toHaveBeenCalled();
  });

  it('đã thích → xóa bản ghi, giảm bộ đếm có điều kiện > 0 (không âm), trả isFavorited = false', async () => {
    const { tx, service } = setup({ favorited: true, count: 9 });

    await expect(service.toggleFavorite(USER_ID, PRODUCT_ID)).resolves.toEqual({
      productId: PRODUCT_ID,
      isFavorited: false,
      favoriteCount: 9,
    });
    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { id: PRODUCT_ID, favoriteCount: { gt: 0 } },
      data: { favoriteCount: { decrement: 1 } },
    });
    expect(tx.productFavorite.create).not.toHaveBeenCalled();
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it('sản phẩm không công khai (HIDDEN/PENDING_REVIEW/SUSPENDED/shop ngừng) → 404, không ghi gì', async () => {
    const { tx, service } = setup({ publicProduct: false });

    await expect(service.toggleFavorite(USER_ID, PRODUCT_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(tx.productFavorite.deleteMany).not.toHaveBeenCalled();
    expect(tx.productFavorite.create).not.toHaveBeenCalled();
    expect(tx.product.update).not.toHaveBeenCalled();
  });
});
