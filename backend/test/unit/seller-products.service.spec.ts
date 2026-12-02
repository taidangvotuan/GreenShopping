import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../src/common/interfaces/authenticated-request.interface';
import type { GreenEvaluationService } from '../../src/modules/shop-product/green-evaluation/green-evaluation.service';
import { ProductImagesService } from '../../src/modules/shop-product/products/product-images.service';
import { SellerProductsService } from '../../src/modules/shop-product/products/seller-products.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const SELLER: AuthenticatedUser = {
  userId: '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11',
  email: 'seller@test.vn',
  roles: ['SELLER'],
  permissions: [],
  jti: 'jti',
  tokenExpiresAt: new Date(),
};
const PRODUCT_ID = '1f6cf027-8a54-498a-89e9-f0fdc6e4b236';
const NOW = new Date('2026-11-30T05:00:00.000Z');

const summaryRow = (status: string) => ({
  id: PRODUCT_ID,
  shopId: 'shop',
  name: 'Bình',
  price: { toString: () => '189000' },
  stock: 5,
  status,
  greenScore: null,
  greenEvaluationStatus: null,
  suspendedReason: null,
  createdAt: NOW,
  category: null,
  images: [{ imageUrl: '/a.png' }],
  _count: { certifications: 0, greenEvidences: 0, greenClaims: 0 },
});

function setup(
  status: string,
  {
    owned = true,
    shopStatus = 'ACTIVE',
    images = 1,
    categoryId = 'cat' as string | null,
    missingRequired = [] as { code: string; name: string }[],
    expired = 0,
  } = {},
) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ product_id: PRODUCT_ID }]),
    product: {
      findFirst: jest.fn().mockResolvedValue(
        owned
          ? {
              id: PRODUCT_ID,
              shopId: 'shop',
              name: 'Bình',
              description: 'Mô tả',
              price: { toString: () => '189000' },
              stock: 5,
              status,
              categoryId,
              shop: { status: shopStatus },
              _count: { images },
            }
          : null,
      ),
      update: jest.fn(),
      findUniqueOrThrow: jest.fn().mockResolvedValue(summaryRow(status)),
    },
    productCertification: { count: jest.fn().mockResolvedValue(expired) },
    productGreenEvidence: { count: jest.fn().mockResolvedValue(0) },
    auditLog: { create: jest.fn() },
  };
  const db = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
  const evaluations = {
    score: jest.fn().mockResolvedValue({ missingRequired, weightedScore: 80 }),
  };
  const service = new SellerProductsService(
    db as unknown as PrismaService,
    new ProductImagesService(),
    evaluations as unknown as GreenEvaluationService,
  );
  return { tx, evaluations, service };
}

describe('SellerProductsService — ẩn/hiện ACTIVE ⇄ HIDDEN (FR-12)', () => {
  it('ACTIVE → HIDDEN ghi audit PRODUCT_HIDE', async () => {
    const { tx, service } = setup('ACTIVE');
    await service.setVisibility(SELLER, PRODUCT_ID, false);
    expect(tx.product.update).toHaveBeenCalledWith({ where: { id: PRODUCT_ID }, data: { status: 'HIDDEN' } });
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'PRODUCT_HIDE' }) });
  });

  it.each([['SUSPENDED'], ['PENDING_REVIEW'], ['DRAFT']])('chặn hiện sản phẩm %s → 409', async (status) => {
    const { tx, service } = setup(status);
    await expect(service.setVisibility(SELLER, PRODUCT_ID, true)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it('sản phẩm không thuộc shop của Seller → 404 (lọc theo chủ shop trong truy vấn)', async () => {
    const { tx, service } = setup('ACTIVE', { owned: false });
    await expect(service.setVisibility(SELLER, PRODUCT_ID, false)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.product.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: PRODUCT_ID, shop: { ownerId: SELLER.userId } } }),
    );
  });
});

describe('SellerProductsService.submit — gửi duyệt (UC-11, UC-22)', () => {
  it('DRAFT đủ điều kiện → PENDING_REVIEW, trả Green Score dự kiến', async () => {
    const { tx, evaluations, service } = setup('DRAFT');
    const result = await service.submit(SELLER, PRODUCT_ID, NOW);
    expect(evaluations.score).toHaveBeenCalledWith(PRODUCT_ID, NOW, { includePending: true }, tx);
    expect(tx.product.update).toHaveBeenCalledWith({ where: { id: PRODUCT_ID }, data: { status: 'PENDING_REVIEW' } });
    expect(result.projected.weightedScore).toBe(80);
  });

  it('SUSPENDED (Seller đã khắc phục) được gửi duyệt lại', async () => {
    const { tx, service } = setup('SUSPENDED');
    await service.submit(SELLER, PRODUCT_ID, NOW);
    expect(tx.product.update).toHaveBeenCalledWith({ where: { id: PRODUCT_ID }, data: { status: 'PENDING_REVIEW' } });
  });

  it('thiếu minh chứng cho tiêu chí bắt buộc → 400 nêu tên tiêu chí', async () => {
    const { tx, service } = setup('DRAFT', { missingRequired: [{ code: 'MATERIAL', name: 'Vật liệu tái chế' }] });
    await expect(service.submit(SELLER, PRODUCT_ID, NOW)).rejects.toThrow('Vật liệu tái chế');
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it.each([
    ['shop chưa ACTIVE', { shopStatus: 'PENDING' }, ConflictException],
    ['chưa có ảnh', { images: 0 }, BadRequestException],
    ['chưa chọn danh mục', { categoryId: null }, BadRequestException],
    ['hồ sơ chờ duyệt đã hết hạn', { expired: 1 }, BadRequestException],
  ])('%s → từ chối', async (_label, options, error) => {
    const { tx, service } = setup('DRAFT', options);
    await expect(service.submit(SELLER, PRODUCT_ID, NOW)).rejects.toBeInstanceOf(error);
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it('đang PENDING_REVIEW hoặc đã ACTIVE → 409', async () => {
    await expect(setup('PENDING_REVIEW').service.submit(SELLER, PRODUCT_ID, NOW)).rejects.toBeInstanceOf(ConflictException);
    await expect(setup('ACTIVE').service.submit(SELLER, PRODUCT_ID, NOW)).rejects.toBeInstanceOf(ConflictException);
  });
});
