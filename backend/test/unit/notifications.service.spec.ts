import { Prisma, type Promotion } from '../../src/generated/prisma/client';
import {
  NOTIFICATION_LIMIT,
  NotificationsService,
  promotionNoticeAt,
} from '../../src/modules/notifications/notifications.service';
import type { GreenAlert, GreenDossierService } from '../../src/modules/shop-product/certifications/green-dossier.service';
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
    const service = new NotificationsService(db as unknown as PrismaService, {} as GreenDossierService);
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

describe('NotificationsService.list: Green Coins và hồ sơ xanh (X-01)', () => {
  const emptyDb = () => ({
    notificationState: { findUnique: jest.fn().mockResolvedValue(null) },
    paymentEvent: { findMany: jest.fn().mockResolvedValue([]) },
    masterOrder: { findMany: jest.fn().mockResolvedValue([]) },
    refund: { findMany: jest.fn().mockResolvedValue([]) },
    orderStatusEvent: { findMany: jest.fn().mockResolvedValue([]) },
    promotion: { findMany: jest.fn().mockResolvedValue([]) },
    greenPointTransaction: { findMany: jest.fn().mockResolvedValue([]) },
    productGreenEvidence: { findMany: jest.fn().mockResolvedValue([]) },
    greenClaim: { findMany: jest.fn().mockResolvedValue([]) },
  });
  const ORDER_ID = '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f';

  it('khách: tin cộng điểm ghi đúng số điểm và mã đơn, tin hoàn điểm kèm lý do; chỉ đọc EARN và REFUND', async () => {
    const db = emptyDb();
    db.greenPointTransaction.findMany.mockResolvedValue([
      { id: 't2', type: 'REFUND', points: 50, masterOrderId: ORDER_ID, note: 'Hoàn điểm đã dùng cho đơn con bị hủy', createdAt: at('21T00:00:00') },
      { id: 't1', type: 'EARN', points: 1250, masterOrderId: ORDER_ID, note: 'Quy tắc v1', createdAt: at('20T00:00:00') },
    ]);
    const service = new NotificationsService(db as unknown as PrismaService, {} as GreenDossierService);
    const { items } = await service.list({ userId: USER_ID, roles: ['CUSTOMER'] } as never, now);
    expect(items.map(({ type, title, message, href }) => ({ type, title, message, href }))).toEqual([
      { type: 'GREEN_COINS', title: 'Đã hoàn Green Coins', message: '+50 Green Coins · GS-2C3D4E5F · Hoàn điểm đã dùng cho đơn con bị hủy', href: '/account/green-coins' },
      { type: 'GREEN_COINS', title: 'Bạn được cộng Green Coins', message: '+1.250 Green Coins · GS-2C3D4E5F', href: '/account/green-coins' },
    ]);
    expect(db.greenPointTransaction.findMany.mock.calls[0][0].where).toMatchObject({
      account: { userId: USER_ID },
      type: { in: ['EARN', 'REFUND'] },
    });
  });

  it('người bán: hạn hồ sơ lấy mốc từ ngày hết hạn, bỏ tin quá 30 ngày và các cảnh báo không phải về hạn', async () => {
    const alert = (overrides: Partial<GreenAlert>): GreenAlert => ({
      productId: 'p1', productName: 'Túi vải', shopName: 'Shop', type: 'EXPIRING_SOON', itemType: 'CERTIFICATION',
      itemId: 'c1', title: 'Chứng nhận FSC', note: null, date: '2027-01-05', ...overrides,
    });
    const dossiers = {
      alerts: jest.fn().mockResolvedValue([
        alert({}),
        alert({ type: 'EXPIRED', itemType: 'EVIDENCE', itemId: 'e1', title: 'Minh chứng tiêu chí Tái chế', date: '2026-12-20' }),
        alert({ type: 'EXPIRED', itemId: 'c-old', date: '2026-11-01' }),
        alert({ type: 'REJECTED', itemId: 'c2', date: '2027-06-01' }),
        alert({ type: 'PRODUCT_SUSPENDED', itemType: 'PRODUCT', itemId: 'p1', date: null }),
      ]),
    };
    const service = new NotificationsService(emptyDb() as unknown as PrismaService, dossiers as unknown as GreenDossierService);
    const actor = { userId: USER_ID, roles: ['SELLER'] } as never;
    const { items } = await service.list(actor, now);
    expect(dossiers.alerts).toHaveBeenCalledWith(actor, now);
    expect(items.map(({ id, title, message, href, createdAt }) => ({ id, title, message, href, createdAt }))).toEqual([
      {
        id: 'green-expiry:EXPIRED:e1',
        title: 'Minh chứng tiêu chí Tái chế đã hết hạn',
        message: 'Túi vải · Hết hạn từ ngày 20/12/2026',
        href: '/seller/products/p1',
        createdAt: at('20T00:00:00'),
      },
      {
        id: 'green-expiry:EXPIRING_SOON:c1',
        title: 'Chứng nhận FSC sắp hết hạn',
        message: 'Túi vải · Hết hạn ngày 05/01/2027',
        href: '/seller/products/p1',
        createdAt: at('06T00:00:00'),
      },
    ]);
  });

  it('người bán: kết quả duyệt minh chứng và tuyên bố xanh kèm lý do khi bị từ chối hoặc cần bổ sung', async () => {
    const db = emptyDb();
    db.productGreenEvidence.findMany.mockResolvedValue([
      { id: 'e1', verificationStatus: 'REJECTED', reviewedAt: at('21T00:00:00'), reviewNote: 'Ảnh mờ', productId: 'p1', product: { name: 'Túi vải' }, criterion: { name: 'Vật liệu tái chế' } },
      { id: 'e2', verificationStatus: 'APPROVED', reviewedAt: at('19T00:00:00'), reviewNote: 'Tốt', productId: 'p1', product: { name: 'Túi vải' }, criterion: { name: 'Bao bì' } },
    ]);
    db.greenClaim.findMany.mockResolvedValue([
      { id: 'g1', status: 'NEEDS_INFO', reviewedAt: at('20T00:00:00'), reviewNote: 'Thiếu hóa đơn', claimTitle: '100% tái chế', productId: 'p1', product: { name: 'Túi vải' } },
    ]);
    const dossiers = { alerts: jest.fn().mockResolvedValue([]) };
    const service = new NotificationsService(db as unknown as PrismaService, dossiers as unknown as GreenDossierService);
    const { items } = await service.list({ userId: USER_ID, roles: ['SELLER'] } as never, now);
    expect(items.map(({ type, title, message }) => ({ type, title, message }))).toEqual([
      { type: 'GREEN_DOSSIER', title: 'Minh chứng bị từ chối', message: 'Túi vải · Tiêu chí Vật liệu tái chế. Lý do: Ảnh mờ' },
      { type: 'GREEN_DOSSIER', title: 'Tuyên bố xanh cần bổ sung', message: 'Túi vải · "100% tái chế". Cần bổ sung: Thiếu hóa đơn' },
      { type: 'GREEN_DOSSIER', title: 'Minh chứng đã được duyệt', message: 'Túi vải · Tiêu chí Bao bì' },
    ]);
    expect(db.productGreenEvidence.findMany.mock.calls[0][0].where).toMatchObject({ product: { shop: { ownerId: USER_ID } } });
  });
});
