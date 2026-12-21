import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  pageArgs,
  pageMeta,
  type Paged,
} from '../../../common/utils/pagination.util';
import { slugify, uniqueSlug } from '../../../common/utils/slug.util';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { escapeLike } from '../products/product-search.service';
import { SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import type { CreateShopDto } from './dto/create-shop.dto';
import type { ShopListFilterDto } from './dto/shop-list-filter.dto';
import type {
  OwnShopResponseDto,
  ShopOwnerResponseDto,
  ShopProductCounts,
  ShopResponseDto,
} from './dto/shop-response.dto';
import type { UpdateShopDto } from './dto/update-shop.dto';

const shopFields = {
  id: true,
  name: true,
  slug: true,
  description: true,
  logoUrl: true,
  brandColor: true,
  rating: true,
  shippingFee: true,
  province: true,
  verifiedAt: true,
  createdAt: true,
  status: true,
} as const satisfies Prisma.ShopSelect;

export const shopSelect = {
  ...shopFields,
  ownerId: true,
  reviewNote: true,
  rejectionReason: true,
} as const satisfies Prisma.ShopSelect;

type PublicShopRow = Prisma.ShopGetPayload<{ select: typeof shopFields }>;
type ShopRow = Prisma.ShopGetPayload<{ select: typeof shopSelect }>;
export type ShopView = ShopOwnerResponseDto;

const publicShop = ({ rating, shippingFee, ...shop }: PublicShopRow): ShopResponseDto => ({
  ...shop,
  rating: Number(rating),
  shippingFee: shippingFee.toString(),
});

export const toShopView = ({ ownerId, reviewNote, rejectionReason, ...shop }: ShopRow): ShopView => ({
  ...publicShop(shop),
  ownerId,
  reviewNote: reviewNote ?? rejectionReason,
  rejectionReason: rejectionReason ?? reviewNote,
});

/** Đăng ký, đổi trạng thái hồ sơ và cấp vai trò dùng cùng thứ tự khóa chủ shop → shop. */
export async function lockShopOwner(tx: Prisma.TransactionClient, ownerId: string) {
  const locked = await tx.$queryRaw<{ user_id: string }[]>`
    SELECT user_id FROM \`user\` WHERE user_id = ${ownerId} FOR UPDATE`;
  if (!locked.length) throw new NotFoundException('Không tìm thấy tài khoản');
}

export async function isShopSeller(tx: Prisma.TransactionClient, ownerId: string): Promise<boolean> {
  const role = await tx.userRole.findFirst({
    where: { userId: ownerId, role: { name: 'SELLER' } },
    select: { userId: true },
  });
  return role !== null;
}

async function requireShopSeller(tx: Prisma.TransactionClient, ownerId: string) {
  if (!(await isShopSeller(tx, ownerId))) {
    throw new ForbiddenException('Chỉ tài khoản có vai trò Người bán mới được gửi hoặc sửa hồ sơ cửa hàng.');
  }
}

async function requireNoPendingShop(tx: Prisma.TransactionClient, ownerId: string) {
  const pending = await tx.shop.findFirst({ where: { ownerId, status: 'PENDING' }, select: { id: true } });
  if (pending) throw new ConflictException('Bạn đã có hồ sơ cửa hàng đang chờ duyệt');
}

@Injectable()
export class ShopsService {
  constructor(private readonly db: PrismaService) {}

  async publicList(query: ShopListFilterDto): Promise<Paged<ShopResponseDto>> {
    const { page, limit, skip, take } = pageArgs(query);
    const term = query.search && escapeLike(query.search);
    const where: Prisma.ShopWhereInput = {
      status: 'ACTIVE',
      ...(term && { OR: [{ name: { contains: term } }, { description: { contains: term } }] }),
    };
    const [items, total] = await this.db.$transaction([
      this.db.shop.findMany({
        where,
        select: shopFields,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip,
        take,
      }),
      this.db.shop.count({ where }),
    ]);
    return { items: items.map(publicShop), meta: pageMeta(total, page, limit) };
  }

  async publicDetail(id: string): Promise<ShopResponseDto> {
    const shop = await this.db.shop.findUnique({
      where: { id, status: 'ACTIVE' },
      select: shopFields,
    });
    if (!shop) throw new NotFoundException('Không tìm thấy cửa hàng');
    return publicShop(shop);
  }

  async mine(ownerId: string): Promise<OwnShopResponseDto[]> {
    const groupProductsByStatus = {
      by: ['shopId', 'status'],
      where: { shop: { ownerId } },
      _count: { _all: true },
    } satisfies Prisma.ProductGroupByArgs;
    const [shops, grouped] = await this.db.$transaction([
      this.db.shop.findMany({
        where: { ownerId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: shopSelect,
      }),
      this.db.product.groupBy(groupProductsByStatus),
    ]);
    const counts = new Map<string, ShopProductCounts>();
    for (const { shopId, status, _count } of grouped) {
      const byStatus = counts.get(shopId) ?? { total: 0 };
      byStatus[status] = _count._all;
      byStatus.total += _count._all;
      counts.set(shopId, byStatus);
    }
    return shops.map((shop) => ({ ...toShopView(shop), productCounts: counts.get(shop.id) ?? { total: 0 } }));
  }

  async create(ownerId: string, dto: CreateShopDto): Promise<ShopView> {
    try {
      return await this.db.$transaction(async (tx) => {
        await lockShopOwner(tx, ownerId);
        await requireShopSeller(tx, ownerId);
        await requireNoPendingShop(tx, ownerId);
        const slug = await uniqueSlug(
          slugify(dto.name, 220) || 'shop',
          async (candidate) => !!(await tx.shop.findUnique({ where: { slug: candidate }, select: { id: true } })),
          220,
        );
        const shop = await tx.shop.create({
          data: {
            ownerId,
            name: dto.name,
            slug,
            description: dto.description || null,
            province: dto.province || null,
          },
          select: shopSelect,
        });
        await writeAudit(tx, {
          actorUserId: ownerId,
          action: SHOP_PRODUCT_AUDIT.SHOP_REGISTER,
          entityType: 'Shop',
          entityId: shop.id,
          newValue: { status: shop.status, name: shop.name, description: shop.description },
        });
        return toShopView(shop);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Đường dẫn cửa hàng vừa được sử dụng. Vui lòng thử lại.');
      }
      throw error;
    }
  }

  update(ownerId: string, id: string, dto: UpdateShopDto): Promise<ShopView> {
    return this.db.$transaction(async (tx) => {
      await lockShopOwner(tx, ownerId);
      await requireShopSeller(tx, ownerId);
      const current = await tx.shop.findUnique({ where: { id, ownerId }, select: shopSelect });
      if (!current) throw new NotFoundException('Không tìm thấy cửa hàng của bạn');
      const resubmitting = current.status === 'REJECTED';
      if (resubmitting) await requireNoPendingShop(tx, ownerId);
      const shop = await tx.shop.update({
        where: { id, ownerId },
        data: {
          name: dto.name,
          ...(dto.description === undefined ? {} : { description: dto.description || null }),
          ...(dto.province === undefined ? {} : { province: dto.province || null }),
          ...(resubmitting ? { status: 'PENDING', reviewNote: null, rejectionReason: null } : {}),
        },
        select: shopSelect,
      });
      await writeAudit(tx, {
        actorUserId: ownerId,
        action: resubmitting ? SHOP_PRODUCT_AUDIT.SHOP_RESUBMIT : SHOP_PRODUCT_AUDIT.SHOP_UPDATE,
        entityType: 'Shop',
        entityId: id,
        oldValue: { status: current.status, name: current.name, description: current.description },
        newValue: { status: shop.status, name: shop.name, description: shop.description },
      });
      return toShopView(shop);
    });
  }

  async pending(): Promise<ShopResponseDto[]> {
    const rows = await this.db.shop.findMany({
      where: { status: 'PENDING' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: shopFields,
    });
    return rows.map(publicShop);
  }
}
