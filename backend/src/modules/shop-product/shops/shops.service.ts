import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { slugify, uniqueSlug } from '../../../common/utils/slug.util';
import type { Prisma, ProductStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { isAdmin, SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import type { CreateShopDto } from './dto/create-shop.dto';
import type { UpdateShopDto } from './dto/update-shop.dto';

export const shopSelect = {
  id: true,
  ownerId: true,
  name: true,
  slug: true,
  description: true,
  logoUrl: true,
  brandColor: true,
  status: true,
  rating: true,
  verifiedAt: true,
  reviewNote: true,
  shippingFee: true,
  createdAt: true,
} as const satisfies Prisma.ShopSelect;
type ShopRow = Prisma.ShopGetPayload<{ select: typeof shopSelect }>;

export interface ShopView extends Omit<ShopRow, 'rating' | 'shippingFee'> {
  rating: number;
  /** DECIMAL(12,0) dạng chuỗi — cùng quy ước giá tiền của API */
  shippingFee: string;
}

export interface OwnedShopView extends ShopView {
  productCounts: Partial<Record<ProductStatus, number>> & { total: number };
}

export const toShopView = (row: ShopRow): ShopView => ({
  ...row,
  rating: Number(row.rating),
  shippingFee: row.shippingFee.toString(),
});

/** Giá trị đưa vào audit log (JSON thuần). */
const auditShape = (row: ShopRow) => ({
  name: row.name,
  slug: row.slug,
  description: row.description,
  logoUrl: row.logoUrl,
  brandColor: row.brandColor,
  status: row.status,
  shippingFee: row.shippingFee.toString(),
});

/**
 * UC-15 / FR-11: Seller (hoặc Customer muốn trở thành Seller) đăng ký và cập nhật shop của mình.
 *  - Shop mới luôn PENDING; Staff/Admin duyệt ở ShopApprovalService.
 *  - Mỗi người chỉ có tối đa một hồ sơ PENDING cùng lúc (tránh spam hàng đợi duyệt).
 *  - Slug UNIQUE: tự sinh từ tên nếu bỏ trống; slug nhập tay bị trùng → 409.
 */
@Injectable()
export class ShopsService {
  constructor(private readonly db: PrismaService) {}

  async register(actor: AuthenticatedUser, dto: CreateShopDto): Promise<ShopView> {
    const pending = await this.db.shop.findFirst({
      where: { ownerId: actor.userId, status: 'PENDING' },
      select: { id: true },
    });
    if (pending) throw new ConflictException('Bạn đã có một hồ sơ mở shop đang chờ duyệt');
    const slug = await this.resolveSlug(dto.slug, dto.name);

    return this.db.$transaction(async (tx) => {
      const created = await tx.shop.create({
        data: {
          ownerId: actor.userId,
          name: dto.name,
          slug,
          description: dto.description || null,
          logoUrl: dto.logoUrl || null,
          brandColor: dto.brandColor?.toUpperCase() ?? null,
          shippingFee: dto.shippingFee ?? 0,
          status: 'PENDING',
        },
        select: shopSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.SHOP_REGISTER,
        entityType: 'Shop',
        entityId: created.id,
        newValue: auditShape(created),
      });
      return toShopView(created);
    });
  }

  /** Shop do người dùng sở hữu (mọi trạng thái) kèm số sản phẩm theo trạng thái. */
  async mine(actor: AuthenticatedUser): Promise<OwnedShopView[]> {
    const shops = await this.db.shop.findMany({
      where: { ownerId: actor.userId },
      select: shopSelect,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    if (!shops.length) return [];
    const counts = await this.db.product.groupBy({
      by: ['shopId', 'status'],
      where: { shopId: { in: shops.map((shop) => shop.id) } },
      _count: { _all: true },
    });
    return shops.map((shop) => {
      const productCounts: OwnedShopView['productCounts'] = { total: 0 };
      for (const row of counts.filter((item) => item.shopId === shop.id)) {
        productCounts[row.status] = row._count._all;
        productCounts.total += row._count._all;
      }
      return { ...toShopView(shop), productCounts };
    });
  }

  async update(actor: AuthenticatedUser, shopId: string, dto: UpdateShopDto): Promise<ShopView> {
    const current = await this.db.shop.findFirst({
      where: { id: shopId, ownerId: isAdmin(actor) ? undefined : actor.userId },
      select: shopSelect,
    });
    if (!current) throw new NotFoundException('Không tìm thấy shop');
    if (dto.slug && dto.slug !== current.slug) await this.assertSlugFree(dto.slug);
    const resubmit = current.status === 'REJECTED';

    return this.db.$transaction(async (tx) => {
      const updated = await tx.shop.update({
        where: { id: shopId },
        data: {
          name: dto.name,
          slug: dto.slug,
          description: dto.description === undefined ? undefined : dto.description || null,
          logoUrl: dto.logoUrl === undefined ? undefined : dto.logoUrl || null,
          brandColor: dto.brandColor === undefined ? undefined : dto.brandColor.toUpperCase(),
          shippingFee: dto.shippingFee,
          // Hồ sơ bị từ chối được sửa → tự gửi duyệt lại; giữ review_note cũ để Staff đối chiếu
          status: resubmit ? 'PENDING' : undefined,
        },
        select: shopSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: resubmit ? SHOP_PRODUCT_AUDIT.SHOP_RESUBMIT : SHOP_PRODUCT_AUDIT.SHOP_UPDATE,
        entityType: 'Shop',
        entityId: shopId,
        oldValue: auditShape(current),
        newValue: auditShape(updated),
      });
      return toShopView(updated);
    });
  }

  private async assertSlugFree(slug: string) {
    if (await this.db.shop.findUnique({ where: { slug }, select: { id: true } })) {
      throw new ConflictException('Slug shop đã được sử dụng');
    }
  }

  private async resolveSlug(slug: string | undefined, name: string): Promise<string> {
    if (slug) {
      await this.assertSlugFree(slug);
      return slug;
    }
    return uniqueSlug(
      slugify(name, 220),
      async (candidate) => Boolean(await this.db.shop.findUnique({ where: { slug: candidate }, select: { id: true } })),
      220,
    );
  }
}
