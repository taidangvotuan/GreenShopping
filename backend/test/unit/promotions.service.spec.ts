import { Prisma, type Promotion } from '../../src/generated/prisma/client';
import type { PaymentsService } from '../../src/modules/payment-refund/payments/payments.service';
import type { CreatePromotionDto } from '../../src/modules/promotion/promotions/dto/create-promotion.dto';
import {
  evaluatePromotion,
  PromotionsService,
} from '../../src/modules/promotion/promotions/promotions.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const now = new Date('2026-12-13T00:00:00Z');
const promotion: Promotion = {
  id: 'promo',
  code: 'GREEN',
  name: 'Giảm 20.000đ',
  active: true,
  createdAt: now,
  startsAt: now,
  endsAt: new Date('2027-01-01T00:00:00Z'),
  type: 'FIXED',
  value: new Prisma.Decimal(20_000),
  minSubtotal: new Prisma.Decimal(100_000),
  minGreenScore: null,
  maxDiscount: null,
  eligibility: 'ALL',
  perUserLimit: 1,
  minReferrals: 1,
  activatedAt: null,
};
const account = { hasOrder: false, qualifiedReferrals: 0, usedCount: 0 };

describe('evaluatePromotion', () => {
  it('áp dụng cho mọi khách kể cả đã mua hàng, ngay từ thời điểm bắt đầu', () => {
    const offer = { promotion, account: { ...account, hasOrder: true } };
    expect(evaluatePromotion(offer, 100_000, now)).toEqual({
      code: 'GREEN',
      discount: 20_000,
      error: null,
      minSubtotal: 100_000,
      shortfall: 0,
    });
  });

  it('chỉ áp dụng cho khách mới khi không có đơn còn hiệu lực', () => {
    const offer = { promotion: { ...promotion, eligibility: 'NEW_CUSTOMER' as const }, account };
    expect(evaluatePromotion(offer, 100_000, now).discount).toBe(20_000);
    const returning = { ...offer, account: { ...account, hasOrder: true } };
    expect(evaluatePromotion(returning, 100_000, now)).toMatchObject({
      code: null,
      discount: 0,
      error: expect.stringContaining('chưa có đơn hàng còn hiệu lực'),
    });
  });

  it('kiểm tra số bạn đã đủ điều kiện so với ngưỡng của từng voucher', () => {
    const referral: Promotion = { ...promotion, eligibility: 'REFERRER', minReferrals: 2 };
    const check = (qualifiedReferrals: number) =>
      evaluatePromotion({ promotion: referral, account: { ...account, qualifiedReferrals } }, 100_000, now);
    expect(check(1).error).toContain('Cần mời ít nhất 2 bạn');
    expect(check(2).discount).toBe(20_000);
  });

  it('từ chối khi hết lượt dù đã đủ điều kiện mời bạn', () => {
    const referral: Promotion = { ...promotion, eligibility: 'REFERRER', perUserLimit: 2 };
    const check = (usedCount: number) =>
      evaluatePromotion(
        { promotion: referral, account: { ...account, qualifiedReferrals: 1, usedCount } },
        100_000,
        now,
      );
    expect(check(1).discount).toBe(20_000);
    expect(check(2)).toMatchObject({ code: null, discount: 0, error: expect.stringContaining('hết 2 lượt') });
    expect(check(3).discount).toBe(0);
  });

  it('báo chính xác số tiền hàng còn thiếu', () => {
    expect(evaluatePromotion({ promotion, account }, 99_999, now)).toMatchObject({
      code: null,
      discount: 0,
      minSubtotal: 100_000,
      shortfall: 1,
    });
  });

  it('yêu cầu điểm công khai cả khi ngưỡng là 0, cho phép điểm đúng bằng ngưỡng', () => {
    const offer = { promotion: { ...promotion, minGreenScore: new Prisma.Decimal(0) }, account };
    expect(evaluatePromotion(offer, 100_000, now, null)).toMatchObject({
      code: null, discount: 0, error: expect.stringContaining('Green Score'),
    });
    expect(evaluatePromotion(offer, 100_000, now, 0).discount).toBe(20_000);
  });

  it('điểm xanh không thay thế điều kiện tài khoản và giá trị đơn tối thiểu', () => {
    const green: Promotion = {
      ...promotion, eligibility: 'NEW_CUSTOMER', minGreenScore: new Prisma.Decimal('80.25'),
    };
    const offer = { promotion: green, account };
    const returning = { promotion: green, account: { ...account, hasOrder: true } };
    expect(evaluatePromotion(returning, 100_000, now, 100).error).toContain('chưa có đơn hàng');
    expect(evaluatePromotion(offer, 100_000, now, 80.24).error).toContain('80,25');
    expect(evaluatePromotion(offer, 99_999, now, 80.25).shortfall).toBe(1);
    expect(evaluatePromotion(offer, 100_000, now, 80.25).discount).toBe(20_000);
  });

  it('giới hạn mức giảm phần trăm theo mức giảm tối đa', () => {
    const percent: Promotion = {
      ...promotion,
      type: 'PERCENT',
      value: new Prisma.Decimal(25),
      maxDiscount: new Prisma.Decimal(30_000),
    };
    const offer = { promotion: percent, account };
    expect(evaluatePromotion(offer, 100_000, now).discount).toBe(25_000);
    expect(evaluatePromotion(offer, 200_000, now).discount).toBe(30_000);
  });

  it('từ chối mã không tồn tại, chưa mở, đã tắt hoặc hết hạn', () => {
    const offer = { promotion, account };
    expect(evaluatePromotion(undefined, 100_000, now).error).toContain('Không tìm thấy');
    expect(evaluatePromotion(offer, 100_000, new Date(now.getTime() - 1)).error).toContain('chưa đến');
    const inactive = { ...offer, promotion: { ...promotion, active: false } };
    expect(evaluatePromotion(inactive, 100_000, now).error).toContain('ngừng');
    expect(evaluatePromotion(offer, 100_000, promotion.endsAt).error).toContain('hết hạn');
  });
});

describe('PromotionsService.save: activated_at (R-06)', () => {
  const input = (active = true): CreatePromotionDto => ({
    code: 'green',
    name: 'Giảm 20.000đ',
    type: 'FIXED',
    value: 20_000,
    minSubtotal: 100_000,
    startsAt: '2026-12-01T00:00:00+07:00',
    endsAt: '2027-01-01T00:00:00+07:00',
    active,
  });

  function setup() {
    const tx = {
      promotion: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue(promotion),
      },
    };
    const db = {
      promotion: { create: jest.fn().mockResolvedValue(promotion) },
      $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)),
    };
    const service = new PromotionsService(db as unknown as PrismaService, {} as PaymentsService);
    return { db, tx, service };
  }

  it('lưu voucher đang bật: chỉ ghi activated_at nếu dòng đang tắt, rồi mới cập nhật', async () => {
    const { tx, service } = setup();
    await service.save(input(), 'promo');
    expect(tx.promotion.updateMany).toHaveBeenCalledWith({
      where: { id: 'promo', active: false },
      data: { activatedAt: expect.any(Date) },
    });
    expect(tx.promotion.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.promotion.update.mock.invocationCallOrder[0],
    );
    expect(tx.promotion.update).toHaveBeenCalledWith({
      where: { id: 'promo' },
      data: expect.objectContaining({ active: true, code: 'GREEN' }),
    });
    expect(tx.promotion.update.mock.calls[0][0].data).not.toHaveProperty('activatedAt');
  });

  it('tắt voucher hoặc tạo voucher mới không ghi activated_at', async () => {
    const { db, tx, service } = setup();
    await service.save(input(false), 'promo');
    expect(tx.promotion.updateMany).not.toHaveBeenCalled();
    await service.save(input());
    expect(db.promotion.create.mock.calls[0][0].data).not.toHaveProperty('activatedAt');
  });
});
