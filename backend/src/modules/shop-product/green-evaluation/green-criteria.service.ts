import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import type { PublishGreenCriteriaDto } from './dto/publish-green-criteria.dto';
import { DEFAULT_SCORING_RULE, totalWeightIsHundred } from './green-score';

const criterionSelect = {
  id: true,
  code: true,
  name: true,
  description: true,
  weight: true,
  scoringRule: true,
  isRequired: true,
  isActive: true,
  ruleVersion: true,
  effectiveFrom: true,
  effectiveTo: true,
  updatedBy: { select: { id: true, fullName: true } },
} as const satisfies Prisma.GreenCriterionSelect;
type CriterionRow = Prisma.GreenCriterionGetPayload<{ select: typeof criterionSelect }>;

export interface GreenCriterionView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  weight: number;
  isRequired: boolean;
  scoringRule: Prisma.JsonValue;
}

export interface GreenCriteriaSet {
  ruleVersion: number | null;
  isActive: boolean;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
  totalWeight: number;
  updatedBy: { id: string; fullName: string } | null;
  criteria: GreenCriterionView[];
}

const toView = (row: CriterionRow): GreenCriterionView => ({
  id: row.id,
  code: row.code,
  name: row.name,
  description: row.description,
  weight: Number(row.weight),
  isRequired: row.isRequired,
  scoringRule: row.scoringRule,
});

function toSet(rows: CriterionRow[]): GreenCriteriaSet {
  const first = rows[0];
  return {
    ruleVersion: first?.ruleVersion ?? null,
    isActive: first?.isActive ?? false,
    effectiveFrom: first?.effectiveFrom ?? null,
    effectiveTo: first?.effectiveTo ?? null,
    totalWeight: Math.round(rows.reduce((sum, row) => sum + Number(row.weight) * 100, 0)) / 100,
    updatedBy: first?.updatedBy ?? null,
    criteria: rows.map(toView),
  };
}

/**
 * UC-20 / FR-21: bộ tiêu chí xanh có phiên bản. Mỗi lần thay đổi = công bố TRỌN BỘ mới (rule_version + 1):
 * đóng các dòng đang áp dụng (is_active = false, effective_to = now) rồi tạo dòng mới — không UPDATE nội dung
 * dòng cũ, nên GreenEvaluationDetail đã lưu vẫn trỏ đúng tiêu chí/trọng số lịch sử.
 */
@Injectable()
export class GreenCriteriaService {
  constructor(private readonly db: PrismaService) {}

  async active(): Promise<GreenCriteriaSet> {
    const rows = await this.db.greenCriterion.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
      select: criterionSelect,
    });
    return toSet(rows);
  }

  /** Lịch sử các phiên bản, mới nhất trước. */
  async versions(): Promise<GreenCriteriaSet[]> {
    const rows = await this.db.greenCriterion.findMany({
      orderBy: [{ ruleVersion: 'desc' }, { code: 'asc' }],
      select: criterionSelect,
    });
    const groups = new Map<number, CriterionRow[]>();
    for (const row of rows) groups.set(row.ruleVersion, [...(groups.get(row.ruleVersion) ?? []), row]);
    return [...groups.values()].map(toSet);
  }

  async publish(actor: AuthenticatedUser, dto: PublishGreenCriteriaDto): Promise<GreenCriteriaSet> {
    const codes = dto.criteria.map((item) => item.code);
    const duplicated = codes.filter((code, index) => codes.indexOf(code) !== index);
    if (duplicated.length) {
      throw new BadRequestException(`Mã tiêu chí bị trùng: ${[...new Set(duplicated)].join(', ')}`);
    }
    if (!totalWeightIsHundred(dto.criteria.map((item) => item.weight))) {
      const total = dto.criteria.reduce((sum, item) => sum + Math.round(item.weight * 100), 0) / 100;
      throw new BadRequestException(`Tổng trọng số các tiêu chí phải bằng 100 (hiện là ${total})`);
    }

    const now = new Date();
    const ruleVersion = await this.db.$transaction(async (tx) => {
      // Khóa toàn bộ bảng tiêu chí (bảng nhỏ, chỉ Admin ghi) → hai lần công bố đồng thời chạy tuần tự,
      // không tạo hai bộ cùng is_active hoặc cùng rule_version.
      await tx.$queryRaw`SELECT criterion_id FROM green_criterion FOR UPDATE`;
      const previous = await tx.greenCriterion.findMany({
        where: { isActive: true },
        orderBy: { code: 'asc' },
        select: { ruleVersion: true, code: true, weight: true, isRequired: true },
      });
      const max = await tx.greenCriterion.aggregate({ _max: { ruleVersion: true } });
      const next = (max._max.ruleVersion ?? 0) + 1;

      await tx.greenCriterion.updateMany({
        where: { isActive: true },
        data: { isActive: false, effectiveTo: now },
      });
      const ids = dto.criteria.map(() => randomUUID());
      await tx.greenCriterion.createMany({
        data: dto.criteria.map((item, index) => ({
          id: ids[index],
          code: item.code,
          name: item.name,
          description: item.description || null,
          weight: item.weight,
          isRequired: item.isRequired,
          scoringRule: { type: item.scoringRule?.type ?? DEFAULT_SCORING_RULE.type },
          isActive: true,
          ruleVersion: next,
          updatedById: actor.userId,
          effectiveFrom: now,
        })),
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_CRITERIA_PUBLISH,
        entityType: 'GreenCriterion',
        entityId: ids[0],
        oldValue: previous.length
          ? {
              ruleVersion: previous[0].ruleVersion,
              criteria: previous.map((item) => ({
                code: item.code,
                weight: Number(item.weight),
                isRequired: item.isRequired,
              })),
            }
          : undefined,
        newValue: {
          ruleVersion: next,
          criteria: dto.criteria.map((item) => ({
            code: item.code,
            weight: item.weight,
            isRequired: item.isRequired,
          })),
        },
      });
      return next;
    });

    const rows = await this.db.greenCriterion.findMany({
      where: { ruleVersion },
      orderBy: { code: 'asc' },
      select: criterionSelect,
    });
    return toSet(rows);
  }
}
