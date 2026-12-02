import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { ReviewShopDto } from '../shop-approval/dto/review-shop.dto';
import type { CreateShopDto } from './dto/create-shop.dto';
import type { OwnShopResponseDto, ShopResponseDto } from './dto/shop-response.dto';
import type { UpdateShopDto } from './dto/update-shop.dto';

const shopFields = {
  id: true,
  name: true,
  slug: true,
  description: true,
  logoUrl: true,
  brandColor: true,
  verifiedAt: true,
  createdAt: true,
  status: true,
} satisfies Prisma.ShopSelect;

const SHOP_REVIEW_ACTION = 'SHOP_REVIEW';

@Injectable()
export class ShopsService {
  constructor(private readonly db: PrismaService) {}

  async publicDetail(id: string): Promise<ShopResponseDto> {
    const shop = await this.db.shop.findUnique({
      where: { id, status: 'ACTIVE' },
      select: shopFields,
    });
    if (!shop) throw new NotFoundException('Không tìm thấy cửa hàng');
    return shop;
  }

  mine(ownerId: string): Promise<OwnShopResponseDto[]> {
    return this.db.shop.findMany({
      where: { ownerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: { ...shopFields, rejectionReason: true },
    });
  }

  create(ownerId: string, dto: CreateShopDto): Promise<ShopResponseDto> {
    const id = randomUUID();
    const readableSlug = dto.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    return this.db.shop.create({
      data: {
        id,
        ownerId,
        name: dto.name,
        slug: `${readableSlug || 'shop'}-${id}`,
        description: dto.description || null,
      },
      select: shopFields,
    });
  }

  async update(ownerId: string, id: string, dto: UpdateShopDto): Promise<ShopResponseDto> {
    const shop = await this.db.shop.findUnique({ where: { id, ownerId }, select: { status: true } });
    if (!shop) throw new NotFoundException('Không tìm thấy cửa hàng của bạn');

    try {
      return await this.db.shop.update({
        where: { id, ownerId, status: shop.status },
        data: {
          name: dto.name,
          ...(dto.description === undefined ? {} : { description: dto.description || null }),
          ...(shop.status === 'REJECTED' ? { status: 'PENDING', rejectionReason: null } : {}),
        },
        select: shopFields,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new ConflictException('Cửa hàng vừa thay đổi trạng thái. Vui lòng tải lại và thử lại.');
      }
      throw error;
    }
  }

  pending(): Promise<ShopResponseDto[]> {
    return this.db.shop.findMany({
      where: { status: 'PENDING' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: shopFields,
    });
  }

  review(actorUserId: string, id: string, dto: ReviewShopDto): Promise<ShopResponseDto> {
    return this.db.$transaction(async (tx) => {
      // Giữ nguyên nội dung từ lúc đối chiếu đến lúc ghi kết quả duyệt.
      await tx.$queryRaw`SELECT shop_id FROM shop WHERE shop_id = ${id} FOR UPDATE`;
      const current = await tx.shop.findUnique({ where: { id }, select: shopFields });
      if (!current) throw new NotFoundException('Không tìm thấy cửa hàng');
      if (current.name !== dto.expectedName || current.description !== dto.expectedDescription) {
        throw new ConflictException('Hồ sơ cửa hàng đã thay đổi. Vui lòng xem lại trước khi duyệt.');
      }
      if (current.status !== 'PENDING') {
        if (current.status === dto.status) return current;
        throw new ConflictException('Cửa hàng không còn chờ duyệt');
      }

      const shop = await tx.shop.update({
        where: { id },
        data: {
          status: dto.status,
          verifiedAt: dto.status === 'ACTIVE' ? new Date() : null,
          rejectionReason: dto.status === 'REJECTED' ? dto.note : null,
        },
        select: shopFields,
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: SHOP_REVIEW_ACTION,
          entityType: 'Shop',
          entityId: id,
          oldValue: { status: 'PENDING' },
          newValue: { status: dto.status },
          note: dto.note,
        },
      });
      return shop;
    });
  }
}
