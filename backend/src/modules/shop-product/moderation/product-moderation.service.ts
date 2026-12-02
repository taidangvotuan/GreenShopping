import { ConflictException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { pageArgs, pageMeta, type Paged } from '../../../common/utils/pagination.util';
import type { Prisma, ProductStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { lockProduct } from '../green-evaluation/green-evaluation.service';
import { escapeLike } from '../products/product-search.service';
import { decimalToNumber, SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import type { ModerationProductFilterDto } from './dto/product-moderation.dto';

/** Trạng thái Staff được phép tạm gỡ: đang bán, đang ẩn hoặc đang chờ duyệt (DRAFT chưa công khai). */
const SUSPENDABLE: ProductStatus[] = ['ACTIVE', 'HIDDEN', 'PENDING_REVIEW'];

const managedSelect = {
  id: true,
  name: true,
  price: true,
  stock: true,
  status: true,
  greenScore: true,
  greenEvaluationStatus: true,
  suspendedReason: true,
  createdAt: true,
  category: { select: { id: true, name: true } },
  shop: { select: { id: true, name: true, status: true, owner: { select: { id: true, fullName: true } } } },
  images: { select: { imageUrl: true }, orderBy: { sortOrder: 'asc' }, take: 1 },
} as const satisfies Prisma.ProductSelect;
type ManagedRow = Prisma.ProductGetPayload<{ select: typeof managedSelect }>;

export type ManagedProduct = Omit<ManagedRow, 'price' | 'greenScore' | 'images'> & {
  price: string;
  greenScore: number | null;
  imageUrl: string | null;
};

const toManaged = ({ price, greenScore, images, ...row }: ManagedRow): ManagedProduct => ({
  ...row,
  price: price.toString(),
  greenScore: decimalToNumber(greenScore),
  imageUrl: images[0]?.imageUrl ?? null,
});

/**
 * UC-22 / FR-24: gỡ và khôi phục sản phẩm vi phạm.
 *  - Staff/Admin tạm gỡ: → SUSPENDED + suspended_reason bắt buộc + audit log. Sản phẩm biến khỏi tìm kiếm/giỏ
 *    (mọi truy vấn công khai và checkout chỉ nhận ACTIVE) nhưng KHÔNG đụng tới đơn đang xử lý.
 *  - Admin khôi phục: SUSPENDED → ACTIVE, xóa suspended_reason, audit log.
 *  - Seller sửa và gửi duyệt lại (→ PENDING_REVIEW) ở SellerProductsService.submit.
 */
@Injectable()
export class ProductModerationService {
  constructor(private readonly db: PrismaService) {}

  async list(filter: ModerationProductFilterDto): Promise<Paged<ManagedProduct>> {
    const { page, limit, skip, take } = pageArgs(filter);
    const and: Prisma.ProductWhereInput[] = [];
    if (filter.status) and.push({ status: filter.status });
    if (filter.shopId) and.push({ shopId: filter.shopId });
    const search = filter.search?.trim();
    if (search) {
      const term = escapeLike(search);
      and.push({ OR: [{ name: { contains: term } }, { shop: { name: { contains: term } } }] });
    }
    const where: Prisma.ProductWhereInput = { AND: and };
    const [total, rows] = await this.db.$transaction([
      this.db.product.count({ where }),
      this.db.product.findMany({
        where,
        select: managedSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
      }),
    ]);
    return { items: rows.map(toManaged), meta: pageMeta(total, page, limit) };
  }

  suspend(actor: AuthenticatedUser, productId: string, reason: string): Promise<ManagedProduct> {
    return this.db.$transaction(async (tx) => {
      await lockProduct(tx, productId);
      const current = await tx.product.findUniqueOrThrow({
        where: { id: productId },
        select: { status: true },
      });
      if (!SUSPENDABLE.includes(current.status)) {
        throw new ConflictException(
          current.status === 'SUSPENDED'
            ? 'Sản phẩm đã bị tạm gỡ trước đó'
            : 'Sản phẩm nháp chưa được công khai nên không cần tạm gỡ',
        );
      }
      const updated = await tx.product.update({
        where: { id: productId },
        data: { status: 'SUSPENDED', suspendedReason: reason },
        select: managedSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.PRODUCT_SUSPEND,
        entityType: 'Product',
        entityId: productId,
        oldValue: { status: current.status },
        newValue: { status: 'SUSPENDED', suspendedReason: reason },
        note: reason,
      });
      return toManaged(updated);
    });
  }

  restore(actor: AuthenticatedUser, productId: string, note?: string): Promise<ManagedProduct> {
    return this.db.$transaction(async (tx) => {
      await lockProduct(tx, productId);
      const current = await tx.product.findUniqueOrThrow({
        where: { id: productId },
        select: { status: true, suspendedReason: true },
      });
      if (current.status !== 'SUSPENDED') {
        throw new ConflictException('Chỉ khôi phục được sản phẩm đang bị tạm gỡ (SUSPENDED)');
      }
      const updated = await tx.product.update({
        where: { id: productId },
        data: { status: 'ACTIVE', suspendedReason: null },
        select: managedSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.PRODUCT_RESTORE,
        entityType: 'Product',
        entityId: productId,
        oldValue: { status: 'SUSPENDED', suspendedReason: current.suspendedReason },
        newValue: { status: 'ACTIVE' },
        note: note || null,
      });
      return toManaged(updated);
    });
  }
}
