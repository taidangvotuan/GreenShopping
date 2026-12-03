import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { ShopOwnershipGuard, type ShopScopedRequest } from '../../src/common/guards/shop-ownership.guard';
import type { PrismaService } from '../../src/prisma/prisma.service';

const OWNER = '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11';
const OTHER = '0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const SHOP = '5e7a2f8c-1b3d-4c6e-8f0a-2b4c6d8e0f1a';
const PRODUCT = '1f6cf027-8a54-498a-89e9-f0fdc6e4b236';

function setup(params: Record<string, string>, user: { userId: string; roles: string[] } | null) {
  const db = {
    shop: { findUnique: jest.fn().mockResolvedValue({ id: SHOP, ownerId: OWNER }) },
    product: { findUnique: jest.fn().mockResolvedValue({ shop: { id: SHOP, ownerId: OWNER } }) },
  };
  const request = { params, user } as unknown as ShopScopedRequest;
  const context = { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
  return { db, request, context, guard: new ShopOwnershipGuard(db as unknown as PrismaService) };
}

describe('ShopOwnershipGuard — Seller chỉ thao tác shop của mình (FR-11)', () => {
  it('chủ shop qua :shopId → cho phép và gắn shopScope', async () => {
    const { guard, context, request } = setup({ shopId: SHOP }, { userId: OWNER, roles: ['SELLER'] });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.shopScope).toEqual({ shopId: SHOP, ownerId: OWNER, isAdmin: false });
  });

  it('Seller khác → 403', async () => {
    const { guard, context } = setup({ shopId: SHOP }, { userId: OTHER, roles: ['SELLER'] });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it(':productId → tra shop của sản phẩm; Seller khác bị chặn', async () => {
    const { guard, context, db } = setup({ productId: PRODUCT }, { userId: OTHER, roles: ['SELLER'] });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.product.findUnique).toHaveBeenCalledWith({
      where: { id: PRODUCT },
      select: { shop: { select: { id: true, ownerId: true } } },
    });
    expect(db.shop.findUnique).not.toHaveBeenCalled();
  });

  it('ADMIN được thao tác hỗ trợ mọi shop', async () => {
    const { guard, context, request } = setup({ productId: PRODUCT }, { userId: OTHER, roles: ['ADMIN'] });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.shopScope?.isAdmin).toBe(true);
  });

  it('shop/sản phẩm không tồn tại → 404; mã không phải UUID → 400 (không truy vấn CSDL)', async () => {
    const missing = setup({ shopId: SHOP }, { userId: OWNER, roles: ['SELLER'] });
    missing.db.shop.findUnique.mockResolvedValue(null);
    await expect(missing.guard.canActivate(missing.context)).rejects.toBeInstanceOf(NotFoundException);

    const invalid = setup({ productId: 'khong-phai-uuid' }, { userId: OWNER, roles: ['SELLER'] });
    await expect(invalid.guard.canActivate(invalid.context)).rejects.toBeInstanceOf(BadRequestException);
    expect(invalid.db.product.findUnique).not.toHaveBeenCalled();
  });

  it('chưa xác thực → 401; route thiếu :shopId/:productId → lỗi cấu hình 500', async () => {
    const anonymous = setup({ shopId: SHOP }, null);
    await expect(anonymous.guard.canActivate(anonymous.context)).rejects.toBeInstanceOf(UnauthorizedException);
    const misconfigured = setup({}, { userId: OWNER, roles: ['SELLER'] });
    await expect(misconfigured.guard.canActivate(misconfigured.context)).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });
});
