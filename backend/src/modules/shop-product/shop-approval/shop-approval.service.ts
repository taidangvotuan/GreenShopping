import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { pageArgs, pageMeta, type Paged } from '../../../common/utils/pagination.util';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import { isShopSeller, lockShopOwner, shopSelect, toShopView, type ShopView } from '../shops/shops.service';
import type { ReviewShopDto, ShopApprovalFilterDto } from './dto/review-shop.dto';

export interface ShopApprovalItem extends ShopView {
  owner: { id: string; fullName: string; email: string; phone: string | null };
}

export interface ShopReviewResult {
  shop: ShopView;
  /** Giữ trường phản hồi cho client cũ. Duyệt shop chỉ cập nhật trạng thái hồ sơ. */
  grantedSellerRole: false;
}

const approvalSelect = {
  ...shopSelect,
  owner: { select: { id: true, fullName: true, email: true, phone: true } },
} as const satisfies Prisma.ShopSelect;

/**
 * UC-15 (Staff/Admin): duyệt hồ sơ mở shop.
 *  - PENDING → ACTIVE: kiểm tra vai trò SELLER của chủ shop, ghi verified_at và xóa review_note.
 *  - PENDING → REJECTED: bắt buộc lý do (review_note).
 * Khóa chủ shop cùng với luồng đăng ký và sửa hồ sơ → chỉ xử lý nội dung đang ở trạng thái PENDING.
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
    return this.applyReview(actor.userId, shopId, 'ACTIVE');
  }

  reject(actor: AuthenticatedUser, shopId: string, reason: string): Promise<ShopReviewResult> {
    return this.applyReview(actor.userId, shopId, 'REJECTED', reason);
  }

  reviewLegacy(actorId: string, shopId: string, dto: ReviewShopDto): Promise<ShopReviewResult> {
    return this.applyReview(actorId, shopId, dto.status, dto.note, dto);
  }

  private async applyReview(
    actorId: string,
    shopId: string,
    status: ReviewShopDto['status'],
    note?: string,
    expected?: Pick<ReviewShopDto, 'expectedName' | 'expectedDescription'>,
  ): Promise<ShopReviewResult> {
    const shopOwner = await this.db.shop.findUnique({ where: { id: shopId }, select: { ownerId: true } });
    if (!shopOwner) throw new NotFoundException('Không tìm thấy cửa hàng');

    return this.db.$transaction(async (tx) => {
      await lockShopOwner(tx, shopOwner.ownerId);
      const current = await tx.shop.findUnique({ where: { id: shopId }, select: shopSelect });
      if (!current) throw new NotFoundException('Không tìm thấy cửa hàng');
      if (expected && (current.name !== expected.expectedName || current.description !== expected.expectedDescription)) {
        throw new ConflictException('Hồ sơ cửa hàng đã thay đổi. Vui lòng xem lại trước khi duyệt.');
      }
      if (current.status !== 'PENDING') {
        if (expected && current.status === status) return { shop: toShopView(current), grantedSellerRole: false };
        throw new ConflictException('Hồ sơ shop không ở trạng thái chờ duyệt (có thể đã được xử lý)');
      }

      const activated = status === 'ACTIVE';
      if (activated && !(await isShopSeller(tx, current.ownerId))) {
        throw new ConflictException('Chủ cửa hàng cần có vai trò Người bán trước khi duyệt hồ sơ.');
      }
      const reviewNote = activated ? null : note ?? null;
      const shop = await tx.shop.update({
        where: { id: shopId },
        data: { status, verifiedAt: activated ? new Date() : null, reviewNote, rejectionReason: reviewNote },
        select: shopSelect,
      });
      const action = expected
        ? SHOP_PRODUCT_AUDIT.SHOP_REVIEW
        : activated
          ? SHOP_PRODUCT_AUDIT.SHOP_APPROVE
          : SHOP_PRODUCT_AUDIT.SHOP_REJECT;
      await writeAudit(tx, {
        actorUserId: actorId,
        action,
        entityType: 'Shop',
        entityId: shopId,
        oldValue: { status: current.status },
        newValue: { status, reviewNote, verifiedAt: shop.verifiedAt?.toISOString() ?? null },
        note,
      });
      return { shop: toShopView(shop), grantedSellerRole: false };
    });
  }
}
