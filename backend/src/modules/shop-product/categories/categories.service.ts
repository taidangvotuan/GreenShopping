import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { slugify, uniqueSlug } from '../../../common/utils/slug.util';
import type { CategoryStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import type { CreateCategoryDto } from './dto/create-category.dto';
import type { UpdateCategoryDto } from './dto/update-category.dto';

export interface CategoryNode {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  status: CategoryStatus;
  /** Số sản phẩm gắn TRỰC TIẾP vào danh mục (chỉ có ở màn quản lý) */
  productCount?: number;
  children: CategoryNode[];
}

type FlatCategory = Omit<CategoryNode, 'children'>;

const categorySelect = { id: true, parentId: true, name: true, slug: true, status: true } as const;

/** Danh sách phẳng → cây 2 cấp, sắp theo tên. Con của danh mục không có trong danh sách bị bỏ qua. */
export function buildCategoryTree(rows: FlatCategory[]): CategoryNode[] {
  const byName = (a: FlatCategory, b: FlatCategory) => a.name.localeCompare(b.name, 'vi') || a.id.localeCompare(b.id);
  const roots = rows.filter((row) => !row.parentId).sort(byName);
  return roots.map((root) => ({
    ...root,
    children: rows
      .filter((row) => row.parentId === root.id)
      .sort(byName)
      .map((child) => ({ ...child, children: [] })),
  }));
}

/**
 * UC-10 / FR-16: danh mục 2 cấp qua parent_id tự tham chiếu.
 *  - Danh mục cha phải là danh mục gốc → không bao giờ có cấp 3.
 *  - Tên không trùng trong cùng cấp; slug UNIQUE toàn hệ thống.
 *  - Ẩn danh mục cha → ẩn luôn danh mục con; không hiện lại con khi cha đang ẩn.
 *  - Chặn xóa danh mục còn danh mục con hoặc đang có sản phẩm tham chiếu (409, FK RESTRICT là chốt chặn cuối).
 */
@Injectable()
export class CategoriesService {
  constructor(private readonly db: PrismaService) {}

  /** Cây danh mục công khai (Storefront, form sản phẩm của Seller): chỉ ACTIVE và cha ACTIVE. */
  async publicTree(): Promise<CategoryNode[]> {
    const rows = await this.db.category.findMany({ where: { status: 'ACTIVE' }, select: categorySelect });
    const active = new Set(rows.map((row) => row.id));
    return buildCategoryTree(rows.filter((row) => !row.parentId || active.has(row.parentId)));
  }

  /** Màn quản lý: mọi trạng thái + số sản phẩm. */
  async manageTree(): Promise<CategoryNode[]> {
    const rows = await this.db.category.findMany({
      select: { ...categorySelect, _count: { select: { products: true } } },
    });
    return buildCategoryTree(rows.map(({ _count, ...row }) => ({ ...row, productCount: _count.products })));
  }

  async create(actor: AuthenticatedUser, dto: CreateCategoryDto): Promise<FlatCategory> {
    const parent = dto.parentId ? await this.assertValidParent(dto.parentId) : null;
    if (parent?.status === 'INACTIVE') {
      throw new BadRequestException('Danh mục cha đang ẩn, hãy hiện danh mục cha trước khi thêm danh mục con');
    }
    await this.assertUniqueName(dto.name, dto.parentId ?? null);
    const slug = await this.resolveSlug(dto.slug, dto.name);

    return this.db.$transaction(async (tx) => {
      const created = await tx.category.create({
        data: { name: dto.name, slug, parentId: dto.parentId ?? null, status: 'ACTIVE' },
        select: categorySelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.CATEGORY_CREATE,
        entityType: 'Category',
        entityId: created.id,
        newValue: { ...created },
      });
      return created;
    });
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateCategoryDto): Promise<FlatCategory> {
    const current = await this.db.category.findUnique({
      where: { id },
      select: { ...categorySelect, _count: { select: { children: true } } },
    });
    if (!current) throw new NotFoundException('Không tìm thấy danh mục');

    const parentId = dto.parentId === undefined ? current.parentId : dto.parentId;
    let parentStatus: CategoryStatus | null = null;
    if (dto.parentId !== undefined && dto.parentId !== null) {
      if (dto.parentId === id) throw new BadRequestException('Danh mục không thể là cha của chính nó');
      if (current._count.children > 0) {
        throw new BadRequestException(
          'Danh mục đang có danh mục con nên không thể chuyển thành danh mục cấp 2 (tối đa 2 cấp)',
        );
      }
      parentStatus = (await this.assertValidParent(dto.parentId)).status;
    } else if (parentId) {
      parentStatus =
        (await this.db.category.findUnique({ where: { id: parentId }, select: { status: true } }))?.status ?? null;
    }

    const name = dto.name ?? current.name;
    if (dto.name !== undefined || dto.parentId !== undefined) await this.assertUniqueName(name, parentId, id);
    if (dto.slug && dto.slug !== current.slug) await this.assertSlugFree(dto.slug);

    const status = dto.status ?? current.status;
    if (status === 'ACTIVE' && parentStatus === 'INACTIVE') {
      throw new BadRequestException('Danh mục cha đang ẩn nên không thể hiện danh mục con');
    }

    return this.db.$transaction(async (tx) => {
      const updated = await tx.category.update({
        where: { id },
        data: { name, slug: dto.slug ?? current.slug, parentId, status },
        select: categorySelect,
      });
      let hiddenChildren = 0;
      if (status === 'INACTIVE' && current.status === 'ACTIVE') {
        hiddenChildren = (
          await tx.category.updateMany({ where: { parentId: id, status: 'ACTIVE' }, data: { status: 'INACTIVE' } })
        ).count;
      }
      const { _count, ...before } = current;
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.CATEGORY_UPDATE,
        entityType: 'Category',
        entityId: id,
        oldValue: { ...before },
        newValue: { ...updated, hiddenChildren },
      });
      return updated;
    });
  }

  async remove(actor: AuthenticatedUser, id: string): Promise<{ id: string }> {
    const current = await this.db.category.findUnique({
      where: { id },
      select: { ...categorySelect, _count: { select: { children: true, products: true } } },
    });
    if (!current) throw new NotFoundException('Không tìm thấy danh mục');
    if (current._count.children > 0) {
      throw new ConflictException('Danh mục còn danh mục con. Hãy xóa hoặc chuyển các danh mục con trước');
    }
    if (current._count.products > 0) {
      throw new ConflictException(
        `Danh mục đang có ${current._count.products} sản phẩm tham chiếu nên không thể xóa. Hãy ẩn danh mục thay vì xóa`,
      );
    }
    try {
      await this.db.$transaction(async (tx) => {
        await tx.category.delete({ where: { id } });
        const { _count, ...before } = current;
        await writeAudit(tx, {
          actorUserId: actor.userId,
          action: SHOP_PRODUCT_AUDIT.CATEGORY_DELETE,
          entityType: 'Category',
          entityId: id,
          oldValue: { ...before },
        });
      });
    } catch (error) {
      // Có sản phẩm/danh mục con được gắn vào đúng lúc xóa → FK RESTRICT (P2003) chặn lại
      if ((error as { code?: string }).code === 'P2003') {
        throw new ConflictException('Danh mục đang được tham chiếu nên không thể xóa');
      }
      throw error;
    }
    return { id };
  }

  private async assertValidParent(parentId: string) {
    const parent = await this.db.category.findUnique({
      where: { id: parentId },
      select: { id: true, parentId: true, status: true },
    });
    if (!parent) throw new NotFoundException('Không tìm thấy danh mục cha');
    if (parent.parentId) {
      throw new BadRequestException('Chỉ hỗ trợ danh mục 2 cấp: danh mục cha phải là danh mục gốc');
    }
    return parent;
  }

  private async assertUniqueName(name: string, parentId: string | null, excludeId?: string) {
    // Cột utf8mb4_unicode_ci → so sánh không phân biệt hoa/thường
    const duplicate = await this.db.category.findFirst({
      where: { name, parentId, id: excludeId ? { not: excludeId } : undefined },
      select: { id: true },
    });
    if (duplicate) throw new ConflictException('Đã có danh mục cùng tên ở cấp này');
  }

  private async assertSlugFree(slug: string) {
    if (await this.db.category.findUnique({ where: { slug }, select: { id: true } })) {
      throw new ConflictException('Slug danh mục đã được sử dụng');
    }
  }

  private async resolveSlug(slug: string | undefined, name: string): Promise<string> {
    if (slug) {
      await this.assertSlugFree(slug);
      return slug;
    }
    return uniqueSlug(slugify(name, 180), async (candidate) =>
      Boolean(await this.db.category.findUnique({ where: { slug: candidate }, select: { id: true } })),
    );
  }
}
