import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { pageArgs, pageMeta, type Paged } from '../../../common/utils/pagination.util';
import type { Prisma, ProductStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { ownedProductWhere } from '../certifications/green-dossier.service';
import { GreenEvaluationService, lockProduct } from '../green-evaluation/green-evaluation.service';
import { decimalToNumber, isAdmin, SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import type { CreateProductDto } from './dto/create-product.dto';
import type { ManagedProductFilterDto, UpdateProductDto } from './dto/update-product.dto';
import { ProductImagesService } from './product-images.service';
import { escapeLike } from './product-search.service';

const summarySelect = {
  id: true,
  shopId: true,
  name: true,
  price: true,
  stock: true,
  weightGrams: true,
  status: true,
  greenScore: true,
  greenEvaluationStatus: true,
  suspendedReason: true,
  createdAt: true,
  category: { select: { id: true, name: true, slug: true } },
  images: { select: { imageUrl: true }, orderBy: { sortOrder: 'asc' }, take: 1 },
  _count: {
    select: {
      certifications: { where: { currentVersion: true, verificationStatus: 'PENDING' } },
      greenEvidences: { where: { verificationStatus: 'PENDING' } },
      greenClaims: { where: { status: 'PENDING' } },
    },
  },
} as const satisfies Prisma.ProductSelect;
type SummaryRow = Prisma.ProductGetPayload<{ select: typeof summarySelect }>;

export interface SellerProductSummary extends Omit<SummaryRow, 'price' | 'greenScore' | 'images' | '_count'> {
  price: string;
  /** Điểm hiện hành (kể cả khi chưa công bố công khai — Seller xem được điểm của mình) */
  greenScore: number | null;
  imageUrl: string | null;
  pending: { certifications: number; evidences: number; claims: number };
}

const toSummary = ({ price, greenScore, images, _count, ...row }: SummaryRow): SellerProductSummary => ({
  ...row,
  price: price.toString(),
  greenScore: decimalToNumber(greenScore),
  imageUrl: images[0]?.imageUrl ?? null,
  pending: {
    certifications: _count.certifications,
    evidences: _count.greenEvidences,
    claims: _count.greenClaims,
  },
});

/** Thông điệp khi không thể ẩn/hiện (FR-12: Seller chỉ chuyển ACTIVE ⇄ HIDDEN). */
const VISIBILITY_BLOCKED: Partial<Record<ProductStatus, string>> = {
  SUSPENDED: 'Sản phẩm đang bị tạm gỡ do vi phạm. Hãy khắc phục và gửi duyệt lại',
  PENDING_REVIEW: 'Sản phẩm đang chờ duyệt nên chưa thể ẩn/hiện',
  DRAFT: 'Sản phẩm nháp cần được gửi duyệt trước khi mở bán',
};

/**
 * UC-11 / FR-12: Seller quản lý sản phẩm thuộc shop của mình.
 * Vòng đời: DRAFT —gửi duyệt→ PENDING_REVIEW —Staff hoàn tất duyệt→ ACTIVE ⇄ HIDDEN;
 *           ACTIVE/HIDDEN/PENDING_REVIEW —Staff tạm gỡ→ SUSPENDED —Seller sửa, gửi duyệt lại→ PENDING_REVIEW.
 * Quyền sở hữu kiểm ở ShopOwnershipGuard VÀ lặp lại trong truy vấn (phòng thủ nhiều lớp).
 */
@Injectable()
export class SellerProductsService {
  constructor(
    private readonly db: PrismaService,
    private readonly images: ProductImagesService,
    private readonly evaluations: GreenEvaluationService,
  ) {}

  async listByShop(
    actor: AuthenticatedUser,
    shopId: string,
    filter: ManagedProductFilterDto,
  ): Promise<Paged<SellerProductSummary>> {
    const { page, limit, skip, take } = pageArgs(filter);
    const and: Prisma.ProductWhereInput[] = [
      { shopId, shop: isAdmin(actor) ? undefined : { ownerId: actor.userId } },
    ];
    if (filter.status) and.push({ status: filter.status });
    const search = filter.search?.trim();
    if (search) and.push({ name: { contains: escapeLike(search) } });
    const where: Prisma.ProductWhereInput = { AND: and };
    const [total, rows] = await this.db.$transaction([
      this.db.product.count({ where }),
      this.db.product.findMany({
        where,
        select: summarySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
      }),
    ]);
    return { items: rows.map(toSummary), meta: pageMeta(total, page, limit) };
  }

  async create(actor: AuthenticatedUser, shopId: string, dto: CreateProductDto): Promise<SellerProductSummary> {
    const shop = await this.db.shop.findFirst({
      where: { id: shopId, ownerId: isAdmin(actor) ? undefined : actor.userId },
      select: { status: true },
    });
    if (!shop) throw new NotFoundException('Không tìm thấy shop');
    if (shop.status !== 'ACTIVE') {
      throw new ConflictException('Shop chưa được duyệt hoặc đang tạm ngưng nên chưa thể đăng sản phẩm');
    }
    if (dto.categoryId) await this.assertCategory(dto.categoryId);

    return this.db.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          shopId,
          name: dto.name,
          description: dto.description,
          price: dto.price,
          stock: dto.stock,
          weightGrams: dto.weightGrams ?? null,
          categoryId: dto.categoryId ?? null,
          status: 'DRAFT',
        },
        select: { id: true },
      });
      await this.images.replace(tx, created.id, dto.images);
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.PRODUCT_CREATE,
        entityType: 'Product',
        entityId: created.id,
        newValue: {
          shopId,
          name: dto.name,
          price: dto.price,
          stock: dto.stock,
          weightGrams: dto.weightGrams ?? null,
          status: 'DRAFT',
        },
      });
      return toSummary(await tx.product.findUniqueOrThrow({ where: { id: created.id }, select: summarySelect }));
    });
  }

  update(actor: AuthenticatedUser, productId: string, dto: UpdateProductDto): Promise<SellerProductSummary> {
    return this.db.$transaction(async (tx) => {
      const current = await this.lockOwned(tx, productId, actor);
      if (current.status === 'PENDING_REVIEW') {
        throw new ConflictException('Sản phẩm đang chờ duyệt nên chưa thể chỉnh sửa');
      }
      // GS-01: `current` đọc sau khi khóa dòng (lockOwned) nên là tồn mới nhất và giữ nguyên tới khi commit.
      if (dto.stock !== undefined && dto.expectedStock !== undefined && dto.expectedStock !== current.stock) {
        throw new ConflictException(
          `Tồn kho đã thay đổi trong lúc bạn chỉnh sửa (hiện còn ${current.stock}). Hãy kiểm tra lại số tồn rồi lưu.`,
        );
      }
      if (dto.categoryId) await this.assertCategory(dto.categoryId, tx);

      const before = {
        name: current.name,
        description: current.description,
        price: current.price.toString(),
        stock: current.stock,
        weightGrams: current.weightGrams,
        categoryId: current.categoryId,
      };
      await tx.product.update({
        where: { id: productId },
        data: {
          name: dto.name,
          description: dto.description,
          price: dto.price,
          stock: dto.stock,
          weightGrams: dto.weightGrams,
          categoryId: dto.categoryId,
        },
      });
      if (dto.images) await this.images.replace(tx, productId, dto.images);

      const changed: Record<string, unknown> = {};
      for (const key of ['name', 'description', 'price', 'stock', 'weightGrams', 'categoryId'] as const) {
        const next = dto[key];
        if (next !== undefined && String(next) !== String(before[key])) changed[key] = next;
      }
      if (dto.images) changed.images = dto.images;
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.PRODUCT_UPDATE,
        entityType: 'Product',
        entityId: productId,
        oldValue: Object.fromEntries(
          Object.keys(changed)
            .filter((key) => key !== 'images')
            .map((key) => [key, before[key as keyof typeof before]]),
        ) as Prisma.InputJsonObject,
        newValue: changed as Prisma.InputJsonObject,
      });
      return toSummary(await tx.product.findUniqueOrThrow({ where: { id: productId }, select: summarySelect }));
    });
  }

  async remove(actor: AuthenticatedUser, productId: string): Promise<{ id: string }> {
    try {
      return await this.db.$transaction(async (tx) => {
        const current = await this.lockOwned(tx, productId, actor);
        if (current.status !== 'DRAFT') {
          throw new ConflictException('Chỉ xóa được sản phẩm nháp. Sản phẩm đã gửi duyệt hãy dùng chức năng ẩn');
        }
        await tx.product.delete({ where: { id: productId } });
        await writeAudit(tx, {
          actorUserId: actor.userId,
          action: SHOP_PRODUCT_AUDIT.PRODUCT_DELETE,
          entityType: 'Product',
          entityId: productId,
          oldValue: { name: current.name, shopId: current.shopId, status: current.status },
        });
        return { id: productId };
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2003') {
        throw new ConflictException('Sản phẩm đã phát sinh giỏ hàng/đơn hàng nên không thể xóa');
      }
      throw error;
    }
  }

  /** FR-12: ACTIVE ⇄ HIDDEN; chặn khi DRAFT / PENDING_REVIEW / SUSPENDED. Gọi lặp cùng trạng thái → không đổi. */
  setVisibility(actor: AuthenticatedUser, productId: string, visible: boolean): Promise<SellerProductSummary> {
    return this.db.$transaction(async (tx) => {
      const current = await this.lockOwned(tx, productId, actor);
      const target: ProductStatus = visible ? 'ACTIVE' : 'HIDDEN';
      if (current.status !== target) {
        const blocked = VISIBILITY_BLOCKED[current.status];
        if (blocked) throw new ConflictException(blocked);
        await tx.product.update({ where: { id: productId }, data: { status: target } });
        await writeAudit(tx, {
          actorUserId: actor.userId,
          action: visible ? SHOP_PRODUCT_AUDIT.PRODUCT_SHOW : SHOP_PRODUCT_AUDIT.PRODUCT_HIDE,
          entityType: 'Product',
          entityId: productId,
          oldValue: { status: current.status },
          newValue: { status: target },
        });
      }
      return toSummary(await tx.product.findUniqueOrThrow({ where: { id: productId }, select: summarySelect }));
    });
  }

  /**
   * UC-11 "gửi duyệt" / UC-22 "Seller sửa và gửi duyệt lại": DRAFT hoặc SUSPENDED → PENDING_REVIEW.
   * Ngoại lệ (Bảng 3.22): shop chưa ACTIVE, thiếu ảnh/danh mục, hồ sơ chờ duyệt đã hết hạn, thiếu minh chứng
   * cho tiêu chí bắt buộc (tính theo Green Score dự kiến: minh chứng APPROVED hoặc PENDING còn hiệu lực).
   */
  submit(actor: AuthenticatedUser, productId: string, now = new Date()) {
    return this.db.$transaction(async (tx) => {
      const current = await this.lockOwned(tx, productId, actor);
      if (current.status !== 'DRAFT' && current.status !== 'SUSPENDED') {
        throw new ConflictException(
          current.status === 'PENDING_REVIEW'
            ? 'Sản phẩm đã được gửi duyệt, vui lòng chờ kết quả'
            : 'Sản phẩm đã được duyệt; hồ sơ xanh bổ sung được gửi duyệt ngay khi khai báo',
        );
      }
      if (current.shop.status !== 'ACTIVE') {
        throw new ConflictException('Shop chưa được duyệt hoặc đang tạm ngưng nên chưa thể gửi duyệt');
      }
      if (current._count.images === 0) throw new BadRequestException('Cần ít nhất 1 ảnh sản phẩm trước khi gửi duyệt');
      if (!current.categoryId) throw new BadRequestException('Vui lòng chọn danh mục trước khi gửi duyệt');

      const [expiredCerts, expiredEvidences] = await Promise.all([
        tx.productCertification.count({
          where: { productId, currentVersion: true, verificationStatus: 'PENDING', expiresAt: { lte: now } },
        }),
        tx.productGreenEvidence.count({
          where: { productId, verificationStatus: 'PENDING', validTo: { lte: now } },
        }),
      ]);
      if (expiredCerts + expiredEvidences > 0) {
        throw new BadRequestException(
          'Có chứng nhận/minh chứng chờ duyệt đã hết hạn. Hãy rút và nộp lại hồ sơ còn hiệu lực',
        );
      }
      const projected = await this.evaluations.score(productId, now, { includePending: true }, tx);
      if (projected.missingRequired.length) {
        throw new BadRequestException(
          `Thiếu minh chứng cho tiêu chí bắt buộc: ${projected.missingRequired.map((item) => item.name).join(', ')}`,
        );
      }

      await tx.product.update({ where: { id: productId }, data: { status: 'PENDING_REVIEW' } });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.PRODUCT_SUBMIT,
        entityType: 'Product',
        entityId: productId,
        oldValue: { status: current.status },
        newValue: { status: 'PENDING_REVIEW', projectedGreenScore: projected.weightedScore },
      });
      return {
        product: toSummary(await tx.product.findUniqueOrThrow({ where: { id: productId }, select: summarySelect })),
        projected,
      };
    });
  }

  private async lockOwned(tx: Prisma.TransactionClient, productId: string, actor: AuthenticatedUser) {
    await lockProduct(tx, productId);
    const product = await tx.product.findFirst({
      where: ownedProductWhere(productId, actor),
      select: {
        id: true,
        shopId: true,
        name: true,
        description: true,
        price: true,
        stock: true,
        weightGrams: true,
        status: true,
        categoryId: true,
        shop: { select: { status: true } },
        _count: { select: { images: true } },
      },
    });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm trong shop của bạn');
    return product;
  }

  /** Danh mục phải tồn tại và đang hiển thị (kể cả danh mục cha). */
  private async assertCategory(categoryId: string, db: Prisma.TransactionClient | PrismaService = this.db) {
    const category = await db.category.findUnique({
      where: { id: categoryId },
      select: { status: true, parent: { select: { status: true } } },
    });
    if (!category || category.status !== 'ACTIVE' || category.parent?.status === 'INACTIVE') {
      throw new BadRequestException('Danh mục không tồn tại hoặc đang ẩn');
    }
  }
}
