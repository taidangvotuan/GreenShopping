import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma, type Promotion } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { PaymentsService } from '../../payment-refund/payments/payments.service';
import type { CreatePromotionDto } from './dto/create-promotion.dto';

const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

interface PromotionAccount {
  hasOrder: boolean;
  qualifiedReferrals: number;
  usedCount: number;
}

function activePromotions(now: Date) {
  return { active: true, startsAt: { lte: now }, endsAt: { gt: now } };
}

// Đọc điều kiện một lần cho cả danh sách, hoặc chỉ mã đang báo giá trong transaction đặt hàng.
export async function accountPromotions(db: Prisma.TransactionClient, userId: string, code?: string) {
  const promotions = await db.promotion.findMany({
    where: code ? { code } : activePromotions(new Date()),
    orderBy: { code: 'asc' },
    include: {
      _count: { select: { redemptions: { where: { userId, status: 'APPLIED' } } } },
    },
  });
  const [order, qualifiedReferrals] = await Promise.all([
    promotions.some((p) => p.eligibility === 'NEW_CUSTOMER')
      ? db.masterOrder.findFirst({ where: { userId, status: { not: 'CANCELLED' } }, select: { id: true } })
      : null,
    promotions.some((p) => p.eligibility === 'REFERRER')
      ? db.referral.count({ where: { inviterId: userId, status: 'QUALIFIED' } })
      : 0,
  ]);
  return promotions.map(({ _count, ...promotion }) => ({
    promotion,
    account: { hasOrder: !!order, qualifiedReferrals, usedCount: _count.redemptions },
  }));
}

export function eligibilityError(promotion: Promotion, account: PromotionAccount): string | null {
  if (promotion.eligibility === 'NEW_CUSTOMER' && account.hasOrder) {
    return 'Voucher chỉ dành cho tài khoản chưa có đơn hàng còn hiệu lực.';
  }
  if (promotion.eligibility === 'REFERRER' && account.qualifiedReferrals < promotion.minReferrals) {
    return `Cần mời ít nhất ${promotion.minReferrals} bạn có đơn giao thành công. Bạn đã mời được ${account.qualifiedReferrals} bạn đủ điều kiện.`;
  }
  if (account.usedCount >= promotion.perUserLimit) {
    return `Bạn đã dùng hết ${promotion.perUserLimit} lượt của voucher này.`;
  }
  return null;
}

export interface PromotionEvaluation {
  code: string | null;
  discount: number;
  error: string | null;
  /** Mức tiền hàng tối thiểu của voucher (chỉ có khi voucher tồn tại). */
  minSubtotal: number | null;
  /** Số tiền hàng còn thiếu để đủ điều kiện (0 nếu đã đủ). */
  shortfall: number;
}

/**
 * Điều kiện tối thiểu so trên TIỀN HÀNG (chưa gồm phí giao): `subtotal >= minSubtotal`.
 * Ví dụ voucher đơn từ 500.000đ → 499.999đ bị từ chối, kèm số tiền còn thiếu.
 */
export function evaluatePromotion(
  offer: { promotion: Promotion; account: PromotionAccount } | undefined,
  subtotal: number,
  now: Date,
  maxGreenScore: number | null = null,
): PromotionEvaluation {
  const minSubtotal = offer ? Number(offer.promotion.minSubtotal) : null;
  const rejected = (error: string, shortfall = 0) => ({
    code: null,
    discount: 0,
    error,
    minSubtotal,
    shortfall,
  });
  if (!offer) return rejected('Không tìm thấy mã voucher.');
  const { promotion, account } = offer;
  if (!promotion.active) return rejected('Voucher đã ngừng áp dụng.');
  if (now < promotion.startsAt) return rejected('Voucher chưa đến thời gian áp dụng.');
  if (now >= promotion.endsAt) return rejected('Voucher đã hết hạn.');
  const error = eligibilityError(promotion, account);
  if (error) return rejected(error);

  if (promotion.minGreenScore !== null) {
    const minimum = Number(promotion.minGreenScore);
    if (maxGreenScore === null || maxGreenScore < minimum) {
      return rejected(
        `Voucher ${promotion.code} cần ít nhất một sản phẩm đã chọn có Green Score công khai từ ${minimum.toLocaleString('vi-VN')} điểm.`,
      );
    }
  }

  if (minSubtotal !== null && subtotal < minSubtotal) {
    return rejected(
      `Voucher ${promotion.code} áp dụng cho tiền hàng từ ${vnd.format(minSubtotal)}. Đơn hiện tại ${vnd.format(subtotal)}, còn thiếu ${vnd.format(minSubtotal - subtotal)}.`,
      minSubtotal - subtotal,
    );
  }
  const value = Number(promotion.value);
  const discount =
    promotion.type === 'FIXED' ? value : Number((BigInt(subtotal) * BigInt(value)) / 100n);
  return {
    code: promotion.code,
    discount: Math.min(subtotal, discount, Number(promotion.maxDiscount ?? subtotal)),
    error: null,
    minSubtotal,
    shortfall: 0,
  };
}

@Injectable()
export class PromotionsService {
  constructor(
    private readonly db: PrismaService,
    private readonly payments: PaymentsService,
  ) {}

  list(forAdmin: boolean) {
    return this.db.promotion.findMany({
      where: forAdmin ? undefined : activePromotions(new Date()),
      orderBy: { code: 'asc' },
    });
  }

  async forAccount(userId: string) {
    await this.payments.expirePending(userId);
    const offers = await accountPromotions(this.db, userId);
    return offers.map(({ promotion, account }) => {
      const error = eligibilityError(promotion, account);
      return { ...promotion, eligible: !error, eligibilityError: error, usedCount: account.usedCount };
    });
  }

  async save(input: CreatePromotionDto, id?: string) {
    const { startsAt, endsAt, ...fields } = input;
    const data = {
      ...fields,
      code: fields.code.toUpperCase(),
      maxDiscount: fields.type === 'PERCENT' ? (fields.maxDiscount ?? null) : null,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
    };
    if (data.endsAt <= data.startsAt) {
      throw new BadRequestException('Thời điểm kết thúc phải sau thời điểm bắt đầu.');
    }
    if (data.type === 'PERCENT' && data.value > 100) {
      throw new BadRequestException('Phần trăm giảm phải từ 1 đến 100.');
    }
    if (data.minGreenScore != null && data.minGreenScore !== Number(data.minGreenScore.toFixed(2))) {
      throw new BadRequestException('Green Score chỉ được có tối đa 2 chữ số thập phân.');
    }
    try {
      if (!id) return await this.db.promotion.create({ data });
      return await this.db.$transaction(async (tx) => {
        // R-06: bật lại voucher đang tắt thì ghi activated_at để chuông báo như tin mới. Điều kiện active = false
        // khóa dòng trong transaction, nên chỉ lần bật thật sự (false → true) mới ghi mốc.
        if (data.active) {
          await tx.promotion.updateMany({ where: { id, active: false }, data: { activatedAt: new Date() } });
        }
        return tx.promotion.update({ where: { id }, data });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Mã voucher đã tồn tại.');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new BadRequestException('Không tìm thấy voucher.');
      }
      throw error;
    }
  }
}
