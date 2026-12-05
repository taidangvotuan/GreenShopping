import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import type {
  CreateCertificationTypeDto,
  UpdateCertificationTypeDto,
} from './dto/certification-type.dto';

const typeSelect = {
  id: true,
  name: true,
  issuer: true,
  standardCode: true,
  description: true,
  isActive: true,
} as const satisfies Prisma.CertificationSelect;

export type CertificationType = Prisma.CertificationGetPayload<{ select: typeof typeSelect }>;
export type ManagedCertificationType = CertificationType & { usageCount: number };

/**
 * UC-20 / FR-21: danh mục loại chứng nhận. Tên và mã tiêu chuẩn không trùng (UNIQUE, không phân biệt hoa/thường);
 * loại đang được sản phẩm tham chiếu không xóa được → chỉ ngưng sử dụng (is_active = false).
 */
@Injectable()
export class CertificationsService {
  constructor(private readonly db: PrismaService) {}

  /** Loại đang sử dụng — Seller chọn khi khai báo chứng nhận cho sản phẩm. */
  listActive(): Promise<CertificationType[]> {
    return this.db.certification.findMany({
      where: { isActive: true },
      select: typeSelect,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  async listManaged(): Promise<ManagedCertificationType[]> {
    const rows = await this.db.certification.findMany({
      select: { ...typeSelect, _count: { select: { products: true } } },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(({ _count, ...row }) => ({ ...row, usageCount: _count.products }));
  }

  async download(user: AuthenticatedUser, id: string): Promise<Uint8Array> {
    const reviewer = user.roles.some((role) => role === 'STAFF' || role === 'ADMIN');
    const row = await this.db.productCertification.findUnique({
      where: { id, documentUrl: null, ...(reviewer ? {} : { product: { shop: { ownerId: user.userId } } }) },
      select: { documentPdf: true },
    });
    if (!row?.documentPdf) throw new NotFoundException('Không tìm thấy tệp PDF của chứng nhận');
    return row.documentPdf;
  }

  async create(actor: AuthenticatedUser, dto: CreateCertificationTypeDto): Promise<CertificationType> {
    await this.assertUnique(dto.name, dto.standardCode);
    return this.db.$transaction(async (tx) => {
      const created = await tx.certification.create({
        data: {
          name: dto.name,
          issuer: dto.issuer,
          standardCode: dto.standardCode || null,
          description: dto.description || null,
        },
        select: typeSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.CERTIFICATION_TYPE_CREATE,
        entityType: 'Certification',
        entityId: created.id,
        newValue: { ...created },
      });
      return created;
    });
  }

  async update(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateCertificationTypeDto,
  ): Promise<CertificationType> {
    const current = await this.db.certification.findUnique({ where: { id }, select: typeSelect });
    if (!current) throw new NotFoundException('Không tìm thấy loại chứng nhận');
    await this.assertUnique(dto.name, dto.standardCode, id);

    return this.db.$transaction(async (tx) => {
      const updated = await tx.certification.update({
        where: { id },
        data: {
          name: dto.name,
          issuer: dto.issuer,
          standardCode: dto.standardCode === undefined ? undefined : dto.standardCode || null,
          description: dto.description === undefined ? undefined : dto.description || null,
          isActive: dto.isActive,
        },
        select: typeSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.CERTIFICATION_TYPE_UPDATE,
        entityType: 'Certification',
        entityId: id,
        oldValue: { ...current },
        newValue: { ...updated },
      });
      return updated;
    });
  }

  async remove(actor: AuthenticatedUser, id: string): Promise<{ id: string }> {
    const current = await this.db.certification.findUnique({
      where: { id },
      select: { ...typeSelect, _count: { select: { products: true } } },
    });
    if (!current) throw new NotFoundException('Không tìm thấy loại chứng nhận');
    if (current._count.products > 0) {
      throw new ConflictException(
        `Loại chứng nhận đang được ${current._count.products} hồ sơ sản phẩm sử dụng nên không thể xóa. Hãy ngưng sử dụng thay vì xóa`,
      );
    }
    try {
      await this.db.$transaction(async (tx) => {
        await tx.certification.delete({ where: { id } });
        const { _count, ...before } = current;
        await writeAudit(tx, {
          actorUserId: actor.userId,
          action: SHOP_PRODUCT_AUDIT.CERTIFICATION_TYPE_DELETE,
          entityType: 'Certification',
          entityId: id,
          oldValue: { ...before },
        });
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2003') {
        throw new ConflictException('Loại chứng nhận đang được sử dụng nên không thể xóa');
      }
      throw error;
    }
    return { id };
  }

  private async assertUnique(name?: string, standardCode?: string, excludeId?: string) {
    const conditions: Prisma.CertificationWhereInput[] = [];
    if (name) conditions.push({ name });
    if (standardCode) conditions.push({ standardCode });
    if (!conditions.length) return;
    const duplicate = await this.db.certification.findFirst({
      where: { OR: conditions, id: excludeId ? { not: excludeId } : undefined },
      select: { name: true, standardCode: true },
    });
    if (!duplicate) return;
    const sameName = name && duplicate.name.toLowerCase() === name.toLowerCase();
    throw new ConflictException(sameName ? 'Tên chứng nhận đã tồn tại' : 'Mã tiêu chuẩn đã tồn tại');
  }
}
