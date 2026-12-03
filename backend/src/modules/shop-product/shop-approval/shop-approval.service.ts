import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { pageArgs, pageMeta, type Paged } from '../../../common/utils/pagination.util';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import { shopSelect, toShopView, type ShopView } from '../shops/shops.service';
import type { ShopApprovalFilterDto } from './dto/review-shop.dto';

export interface ShopApprovalItem extends ShopView {
  owner: { id: string; fullName: string; email: string; phone: string | null };
}

export interface ShopReviewResult {
  shop: ShopView;
  /** true khi lần duyệt này cấp thêm vai trò SELLER cho chủ shop */
  grantedSellerRole: boolean;
}

const approvalSelect = {
  ...shopSelect,
  owner: { select: { id: true, fullName: true, email: true, phone: true } },
} as const satisfies Prisma.ShopSelect;

/**
 * UC-15 (Staff/Admin): duyệt hồ sơ mở shop.
 *  - PENDING → ACTIVE: ghi verified_at, xóa review_note, cấp thêm vai trò SELLER nếu chủ shop chưa có
 *    (giữ nguyên vai trò cũ như CUSTOMER để không mất lịch sử mua hàng); JwtStrategy đọc vai trò từ CSDL
 *    ở mỗi request nên quyền SELLER có hiệu lực ngay ở API.
 *  - PENDING → REJECTED: bắt buộc lý do (review_note).
 * Khóa dòng shop (FOR UPDATE) → hai Staff thao tác cùng lúc không ghi đè nhau; chỉ hồ sơ PENDING mới được xử lý.
 */
@Injectable()
export class ShopApprovalService {
  constructor(private readonly db: PrismaService) {}

  async list(filter: ShopApprovalFilterDto): Promise<Paged<ShopApprovalItem>> {
    const { page, limit, skip, take } = pageArgs(filter);
    const where: Prisma.ShopWhereInput = { status: filter.status ?? 'PENDING' };
    const [total, rows] = await this.db.$transaction([
      this.db.shop.count({ where }),
      this.db.shop.findMany({
        where,
        select: approvalSelect,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip,
        take,
      }),
    ]);
    return {
      items: rows.map(({ owner, ...shop }) => ({ ...toShopView(shop), owner })),
      meta: pageMeta(total, page, limit),
    };
  }

  approve(actor: AuthenticatedUser, shopId: string): Promise<ShopReviewResult> {
    return this.db.$transaction(async (tx) => {
      const current = await this.lockPending(tx, shopId);
      const shop = await tx.shop.update({
        where: { id: shopId },
        data: { status: 'ACTIVE', verifiedAt: new Date(), reviewNote: null },
        select: shopSelect,
      });

      const sellerRole = await tx.role.findUnique({ where: { name: 'SELLER' }, select: { id: true } });
      if (!sellerRole) throw new InternalServerErrorException('Hệ thống chưa khởi tạo vai trò SELLER');
      const existing = await tx.userRole.findUnique({
        where: { userId_roleId: { userId: current.ownerId, roleId: sellerRole.id } },
        select: { userId: true },
      });
      const grantedSellerRole = !existing;
      if (grantedSellerRole) {
        const before = await tx.userRole.findMany({
          where: { userId: current.ownerId },
          select: { role: { select: { name: true } } },
        });
        await tx.userRole.create({ data: { userId: current.ownerId, roleId: sellerRole.id } });
        const previousRoles = before.map((item) => item.role.name).sort();
        await writeAudit(tx, {
          actorUserId: actor.userId,
          action: SHOP_PRODUCT_AUDIT.ROLE_GRANT,
          entityType: 'User',
          entityId: current.ownerId,
          oldValue: { roles: previousRoles },
          newValue: { roles: [...previousRoles, 'SELLER'].sort() },
          note: `Duyệt shop ${shopId}`,
        });
      }

      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.SHOP_APPROVE,
        entityType: 'Shop',
        entityId: shopId,
        oldValue: { status: current.status },
        newValue: { status: 'ACTIVE', verifiedAt: shop.verifiedAt?.toISOString() ?? null, grantedSellerRole },
      });
      return { shop: toShopView(shop), grantedSellerRole };
    });
  }

  reject(actor: AuthenticatedUser, shopId: string, reason: string): Promise<ShopReviewResult> {
    return this.db.$transaction(async (tx) => {
      const current = await this.lockPending(tx, shopId);
      const shop = await tx.shop.update({
        where: { id: shopId },
        data: { status: 'REJECTED', reviewNote: reason },
        select: shopSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.SHOP_REJECT,
        entityType: 'Shop',
        entityId: shopId,
        oldValue: { status: current.status },
        newValue: { status: 'REJECTED' },
        note: reason,
      });
      return { shop: toShopView(shop), grantedSellerRole: false };
    });
  }

  private async lockPending(tx: Prisma.TransactionClient, shopId: string) {
    const locked = await tx.$queryRaw<{ shop_id: string }[]>`
      SELECT shop_id FROM shop WHERE shop_id = ${shopId} FOR UPDATE`;
    if (!locked.length) throw new NotFoundException('Không tìm thấy shop');
    const current = await tx.shop.findUniqueOrThrow({
      where: { id: shopId },
      select: { status: true, ownerId: true },
    });
    if (current.status !== 'PENDING') {
      throw new ConflictException('Hồ sơ shop không ở trạng thái chờ duyệt (có thể đã được xử lý)');
    }
    return current;
  }
}
