import { ConflictException, Injectable } from '@nestjs/common';
import {
  Prisma,
  type GreenPointRule,
  type ShippingMethod,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { CreatePointRuleDto } from './dto/create-point-rule.dto';

/** Giá trị quy đổi khi TIÊU điểm: 1 Điểm xanh = 100 ₫ (giữ nguyên mô hình trừ điểm khi checkout). */
export const POINT_VALUE = 100;

export type PointRuleValues = Pick<
  GreenPointRule,
  'vndPerPoint' | 'greenMultiplierPct' | 'ecoPackagingBonus'
>;

/** Quy tắc đang áp dụng; id/version null khi CSDL chưa có dòng nào (dùng DEFAULT_POINT_RULE). */
export interface ActivePointRule extends PointRuleValues {
  id: string | null;
  version: number | null;
}

/** Mặc định = phiên bản 1 trong migration 20261209090000 (1 điểm / 10.000 ₫, ×1,5 khi giao xanh, +5 bao bì xanh). */
export const DEFAULT_POINT_RULE: PointRuleValues = {
  vndPerPoint: 10_000,
  greenMultiplierPct: 150,
  ecoPackagingBonus: 5,
};

export interface EarnInput {
  subtotal: number;
  voucherDiscount: number;
  pointDiscount: number;
  shippingMethod: ShippingMethod;
  ecoPackaging: boolean;
}

export interface EarnBreakdown {
  /** Tiền hàng thực trả (đã trừ voucher và điểm) — không tính phí giao, không tích điểm trên phần trả bằng điểm. */
  paidGoods: number;
  basePoints: number;
  /** Điểm cộng thêm do giao GREEN (đã nhân hệ số). */
  greenBonus: number;
  packagingBonus: number;
  points: number;
}

/**
 * UC-08 — số Green Coins cộng khi một đơn con giao thành công. Số học nguyên:
 * base = floor(tiền hàng thực trả / vnd_per_point); GREEN → floor(base × green_multiplier_pct / 100);
 * bao bì xanh → + eco_packaging_bonus.
 */
export function computeEarnedPoints(rule: PointRuleValues, input: EarnInput): EarnBreakdown {
  const paidGoods = Math.max(0, input.subtotal - input.voucherDiscount - input.pointDiscount);
  const basePoints = Math.floor(paidGoods / rule.vndPerPoint);
  const shippingPoints =
    input.shippingMethod === 'GREEN'
      ? Math.floor((basePoints * rule.greenMultiplierPct) / 100)
      : basePoints;
  const packagingBonus = input.ecoPackaging ? rule.ecoPackagingBonus : 0;
  return {
    paidGoods,
    basePoints,
    greenBonus: shippingPoints - basePoints,
    packagingBonus,
    points: shippingPoints + packagingBonus,
  };
}

export function describeEarn(breakdown: EarnBreakdown): string {
  const parts = [`${breakdown.basePoints} điểm gốc`];
  if (breakdown.greenBonus) parts.push(`+${breakdown.greenBonus} giao xanh`);
  if (breakdown.packagingBonus) parts.push(`+${breakdown.packagingBonus} bao bì xanh`);
  return `Giao thành công: ${parts.join(', ')}`;
}

/**
 * Chia số điểm đã TIÊU của đơn tổng cho từng đơn con để hoàn đúng phần khi chỉ hủy một đơn con.
 * point_discount của đơn con được chia theo tiền (có thể không chia hết cho 100 ₫), nên dùng lũy kế theo thứ tự id:
 * điểm_i = floor(lũy kế_i / POINT_VALUE) − floor(lũy kế_{i−1} / POINT_VALUE). Tổng các phần = số điểm đã dùng.
 */
export function allocateSpentPoints(
  subOrders: readonly { id: string; pointDiscount: number }[],
  pointValue = POINT_VALUE,
): Map<string, number> {
  const allocation = new Map<string, number>();
  let running = 0;
  let previous = 0;
  for (const subOrder of subOrders.toSorted((left, right) => left.id.localeCompare(right.id))) {
    running += subOrder.pointDiscount;
    const cumulative = Math.floor(running / pointValue);
    allocation.set(subOrder.id, cumulative - previous);
    previous = cumulative;
  }
  return allocation;
}

@Injectable()
export class GreenPointRulesService {
  constructor(private readonly db: PrismaService) {}

  async active(db: Prisma.TransactionClient = this.db): Promise<ActivePointRule> {
    const rule = await db.greenPointRule.findFirst({
      where: { isActive: true },
      orderBy: { version: 'desc' },
    });
    if (!rule) return { id: null, version: null, ...DEFAULT_POINT_RULE };
    return {
      id: rule.id,
      version: rule.version,
      vndPerPoint: rule.vndPerPoint,
      greenMultiplierPct: rule.greenMultiplierPct,
      ecoPackagingBonus: rule.ecoPackagingBonus,
    };
  }

  history() {
    return this.db.greenPointRule.findMany({
      orderBy: { version: 'desc' },
      take: 20,
      include: { updatedBy: { select: { fullName: true, email: true } } },
    });
  }

  /**
   * Công bố phiên bản quy tắc mới (ADMIN): đóng dòng đang áp dụng và tạo version + 1. Không sửa dòng cũ nên các
   * bút toán EARN đã ghi vẫn trỏ đúng quy tắc đã dùng (cùng nguyên tắc phiên bản hóa với bộ tiêu chí xanh).
   */
  async publish(actorUserId: string, input: CreatePointRuleDto) {
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT rule_id FROM green_point_rule WHERE is_active = true FOR UPDATE`;
        const latest = await tx.greenPointRule.findFirst({ orderBy: { version: 'desc' } });
        const now = new Date();
        await tx.greenPointRule.updateMany({
          where: { isActive: true },
          data: { isActive: false, effectiveTo: now },
        });
        const created = await tx.greenPointRule.create({
          data: {
            version: (latest?.version ?? 0) + 1,
            vndPerPoint: input.vndPerPoint,
            greenMultiplierPct: input.greenMultiplierPct,
            ecoPackagingBonus: input.ecoPackagingBonus,
            isActive: true,
            effectiveFrom: now,
            updatedById: actorUserId,
          },
        });
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: 'GREEN_POINT_RULE_PUBLISH',
            entityType: 'GreenPointRule',
            entityId: created.id,
            oldValue: latest
              ? {
                  version: latest.version,
                  vndPerPoint: latest.vndPerPoint,
                  greenMultiplierPct: latest.greenMultiplierPct,
                  ecoPackagingBonus: latest.ecoPackagingBonus,
                }
              : undefined,
            newValue: {
              version: created.version,
              vndPerPoint: created.vndPerPoint,
              greenMultiplierPct: created.greenMultiplierPct,
              ecoPackagingBonus: created.ecoPackagingBonus,
            },
          },
        });
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Quy tắc vừa được người khác cập nhật. Vui lòng tải lại.');
      }
      throw error;
    }
  }
}
