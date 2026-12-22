import { Prisma, type Promotion } from '../../src/generated/prisma/client';
import {
  NOTIFICATION_LIMIT,
  NotificationsService,
  promotionNoticeAt,
} from '../../src/modules/notifications/notifications.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const USER_ID = '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11';
const now = new Date('2026-12-22T12:00:00Z');
const at = (iso: string) => new Date(`2026-12-${iso}Z`);

const promotion: Promotion = {
  id: 'promo-1',
  code: 'MOI2BAN',
  name: 'Mời 2 bạn giảm 30.000đ',
  type: 'FIXED',
  value: new Prisma.Decimal(30_000),
  minSubtotal: new Prisma.Decimal(0),
  maxDiscount: null,
  startsAt: at('01T00:00:00'),
  endsAt: new Date('2027-03-01T00:00:00Z'),
  active: true,
  eligibility: 'ALL',
  minReferrals: 1,
  perUserLimit: 1,
  minGreenScore: null,
  createdAt: at('01T00:00:00'),
  activatedAt: null,
};

describe('promotionNoticeAt (R-06)', () => {
  it('voucher thường: mốc muộn hơn giữa lúc tạo và lúc bắt đầu', () => {
    expect(promotionNoticeAt({ ...promotion, startsAt: at('05T00:00:00') }, [])).toEqual(at('05T00:00:00'));
    expect(promotionNoticeAt({ ...promotion, createdAt: at('06T00:00:00') }, [])).toEqual(at('06T00:00:00'));
  });

  it('voucher được Admin bật lại: mốc là lúc bật lại', () => {
    expect(promotionNoticeAt({ ...promotion, activatedAt: at('20T08:00:00') }, [])).toEqual(at('20T08:00:00'));
  });

  it('voucher REFERRER: mốc là lúc lời mời thứ min_referrals đủ điều kiện, lời mời sau đó không dời mốc', () => {
    const referrer = { ...promotion, eligibility: 'REFERRER' as const, minReferrals: 2 };
    // Thứ tự đọc từ DB không quan trọng: 18/12 là lời mời thứ 2 theo thời gian
    const qualified = [at('21T09:00:00'), at('10T09:00:00'), at('18T09:00:00')];
    expect(promotionNoticeAt(referrer, qualified)).toEqual(at('18T09:00:00'));
    // qualified_at NULL (dữ liệu cũ) coi như rất cũ
    expect(promotionNoticeAt(referrer, [null, at('15T09:00:00')])).toEqual(at('15T09:00:00'));
    // Chưa đủ min_referrals: giữ mốc của voucher (chuông vẫn lọc theo điều kiện tài khoản)
    expect(promotionNoticeAt(referrer, [at('15T09:00:00')])).toEqual(at('01T00:00:00'));
  });

  it('voucher REFERRER đủ điều kiện từ trước lúc tạo: mốc vẫn là lúc tạo', () => {
    const referrer = { ...promotion, eligibility: 'REFERRER' as const, createdAt: at('12T00:00:00') };
    expect(promotionNoticeAt(referrer, [at('03T00:00:00')])).toEqual(at('12T00:00:00'));
  });
});

describe('NotificationsService.list: khuyến mãi (R-06)', () => {
  const seenAt = at('16T00:00:00');

  function setup(promotions: Promotion[], qualifiedAt: Date[], newerPayments = 0) {
    const payments = Array.from({ length: newerPayments }, (_, index) => ({
      id: BigInt(index + 1),
      status: 'SUCCEEDED',
      createdAt: new Date(at('17T00:00:00').getTime() + index * 60_000),
      payment: { method: 'MOCK', amount: new Prisma.Decimal(100_000), masterOrderId: `order-${index}` },
    }));
    const db = {
      notificationState: { findUnique: jest.fn().mockResolvedValue({ userId: USER_ID, seenAt }) },
      paymentEvent: { findMany: jest.fn().mockResolvedValue(payments) },
      masterOrder: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
      refund: { findMany: jest.fn().mockResolvedValue([]) },
      orderStatusEvent: { findMany: jest.fn().mockResolvedValue([]) },
      greenPointTransaction: { findMany: jest.fn().mockResolvedValue([]) },
      promotion: {
        findMany: jest.fn().mockResolvedValue(promotions.map((p) => ({ ...p, _count: { redemptions: 0 } }))),
      },
      referral: {
        count: jest.fn().mockResolvedValue(qualifiedAt.length),
        findMany: jest.fn().mockResolvedValue(qualifiedAt.map((date) => ({ qualifiedAt: date }))),
      },
    };
    const service = new NotificationsService(db as unknown as PrismaService);
    const promotionItem = async () =>
      (await service.list({ userId: USER_ID, roles: ['CUSTOMER'] } as never, now)).items.find(
        (item) => item.type === 'PROMOTION',
      );
    return { db, promotionItem };
  }

  it('khách vừa đủ điều kiện voucher REFERRER cũ: tin chưa đọc, mốc là lúc lời mời thứ 2 đủ điều kiện', async () => {
    const referrer = { ...promotion, eligibility: 'REFERRER' as const, minReferrals: 2 };
    const { promotionItem } = setup([referrer], [at('10T09:00:00'), at('20T09:00:00')]);
    expect(await promotionItem()).toMatchObject({ createdAt: at('20T09:00:00'), unread: true });
  });

  it('không bị 20 tin mới hơn mốc cũ đẩy ra ngoài sau khi đủ điều kiện', async () => {
    const referrer = { ...promotion, eligibility: 'REFERRER' as const, minReferrals: 2 };
    const { promotionItem } = setup([referrer], [at('10T09:00:00'), at('20T09:00:00')], NOTIFICATION_LIMIT);
    expect(await promotionItem()).toMatchObject({ createdAt: at('20T09:00:00'), unread: true });
  });

  it('Admin bật lại voucher cũ: tin chưa đọc theo mốc bật lại', async () => {
    const { promotionItem } = setup([{ ...promotion, activatedAt: at('21T08:00:00') }], []);
    expect(await promotionItem()).toMatchObject({ createdAt: at('21T08:00:00'), unread: true });
  });

  it('voucher không đổi gì sau lần xem: vẫn là tin đã đọc, không hỏi lời mời khi không có voucher REFERRER', async () => {
    const { db, promotionItem } = setup([promotion], []);
    expect(await promotionItem()).toMatchObject({ createdAt: at('01T00:00:00'), unread: false });
    expect(db.referral.findMany).not.toHaveBeenCalled();
  });
});
