import type { GreenEvaluationService } from '../../src/modules/shop-product/green-evaluation/green-evaluation.service';
import { GreenExpiryScheduler } from '../../src/modules/shop-product/green-evaluation/green-expiry.scheduler';
import type { PrismaService } from '../../src/prisma/prisma.service';

const NOW = new Date('2026-11-30T05:00:00.000Z');
const P1 = '1f6cf027-8a54-498a-89e9-f0fdc6e4b236';
const P2 = '2a7df138-9b65-4a9b-9a0a-a1b2c3d4e5f6';

/** changed[productId] = [số chứng nhận, số minh chứng] chuyển EXPIRED trong lượt quét */
type Changed = Record<string, [number, number]>;

/** Minh chứng APPROVED đã đến ngày hiệu lực + thời điểm GreenEvaluation hiện hành của sản phẩm */
interface Effective {
  productId: string;
  validFrom: Date;
  evaluatedAt?: Date;
}

const effectiveRows = (rows: Effective[], productId?: string) =>
  rows
    .filter((row) => !productId || row.productId === productId)
    .map(({ productId: id, validFrom, evaluatedAt }) => ({
      productId: id,
      validFrom,
      product: { greenEvaluations: evaluatedAt ? [{ evaluatedAt }] : [] },
    }));

function setup({
  certs = [P1],
  evidences = [P2],
  changed = { [P1]: [1, 0], [P2]: [0, 2] } as Changed,
  effective = [],
  effectiveInLock,
}: { certs?: string[]; evidences?: string[]; changed?: Changed; effective?: Effective[]; effectiveInLock?: Effective[] } = {}) {
  let current = '';
  const tx = {
    $queryRaw: jest.fn((_strings: TemplateStringsArray, productId: string) => {
      current = productId;
      return Promise.resolve([{ product_id: productId }]);
    }),
    productCertification: {
      updateMany: jest.fn(() => Promise.resolve({ count: changed[current]?.[0] ?? 0 })),
    },
    productGreenEvidence: {
      updateMany: jest.fn(() => Promise.resolve({ count: changed[current]?.[1] ?? 0 })),
      findMany: jest.fn(({ where }: { where: { productId?: string } }) =>
        Promise.resolve(effectiveRows(effectiveInLock ?? effective, where.productId)),
      ),
    },
    auditLog: { create: jest.fn() },
  };
  const db = {
    productCertification: { findMany: jest.fn().mockResolvedValue(certs.map((productId) => ({ productId }))) },
    productGreenEvidence: {
      // Truy vấn hết hạn lọc theo validTo; truy vấn "đến ngày hiệu lực" lọc thêm validFrom
      findMany: jest.fn(({ where }: { where: { validFrom?: unknown } }) =>
        Promise.resolve(where.validFrom ? effectiveRows(effective) : evidences.map((productId) => ({ productId }))),
      ),
    },
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  const evaluations = { evaluate: jest.fn().mockResolvedValue({ version: 2 }) };
  const scheduler = new GreenExpiryScheduler(
    db as unknown as PrismaService,
    evaluations as unknown as GreenEvaluationService,
  );
  return { db, tx, evaluations, scheduler };
}

describe('GreenExpiryScheduler — hồ sơ xanh hết hạn (FR-25, UC-09 System)', () => {
  it('APPROVED quá hạn → EXPIRED, audit (actor NULL) và tạo GreenEvaluation mới do hệ thống (evaluated_by NULL)', async () => {
    const { tx, evaluations, scheduler } = setup();
    const result = await scheduler.sweep(NOW);

    expect(result).toEqual({
      checkedAt: NOW.toISOString(),
      expiredCertifications: 1,
      expiredEvidences: 2,
      activatedProducts: 0,
      reevaluatedProducts: 2,
    });
    expect(tx.productCertification.updateMany).toHaveBeenCalledWith({
      where: { productId: P1, currentVersion: true, verificationStatus: 'APPROVED', expiresAt: { lte: NOW } },
      data: { verificationStatus: 'EXPIRED' },
    });
    expect(tx.productGreenEvidence.updateMany).toHaveBeenCalledWith({
      where: { productId: P2, verificationStatus: 'APPROVED', validTo: { lte: NOW } },
      data: { verificationStatus: 'EXPIRED' },
    });
    expect(evaluations.evaluate).toHaveBeenCalledWith(tx, P1, null, NOW, expect.stringContaining('hết hạn'));
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ actorUserId: null, action: 'GREEN_RECORD_EXPIRE', entityId: P1 }),
    });
    // Khóa dòng product trước khi cập nhật hồ sơ
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.productCertification.updateMany.mock.invocationCallOrder[0],
    );
  });

  it('hồ sơ đã được xử lý ở lượt khác (không còn dòng đổi) → không tạo đánh giá mới', async () => {
    const { evaluations, scheduler } = setup({ certs: [P1], evidences: [], changed: {} });
    const result = await scheduler.sweep(NOW);
    expect(result.reevaluatedProducts).toBe(0);
    expect(evaluations.evaluate).not.toHaveBeenCalled();
  });

  it('minh chứng đã duyệt vừa đến ngày bắt đầu hiệu lực (giờ VN) → tính lại một lần do hệ thống', async () => {
    const startsToday = new Date('2026-11-30T00:00:00.000Z'); // 00:00 giờ VN = 29/11 17:00 UTC
    const { db, evaluations, scheduler } = setup({
      certs: [],
      evidences: [],
      effective: [
        // Đánh giá hiện hành lúc 29/11 16:59 UTC (23:59 giờ VN) — trước ngày hiệu lực → cần tính lại
        { productId: P1, validFrom: startsToday, evaluatedAt: new Date('2026-11-29T16:59:59.000Z') },
        // Đánh giá hiện hành đúng 00:00 giờ VN — đã tính minh chứng này
        { productId: P2, validFrom: startsToday, evaluatedAt: new Date('2026-11-29T17:00:00.000Z') },
      ],
    });
    const result = await scheduler.sweep(NOW);

    expect(result).toMatchObject({ activatedProducts: 1, reevaluatedProducts: 1 });
    expect(evaluations.evaluate).toHaveBeenCalledTimes(1);
    expect(evaluations.evaluate).toHaveBeenCalledWith(expect.anything(), P1, null, NOW, expect.stringContaining('ngày bắt đầu hiệu lực'));
    // Ngày D có hiệu lực từ 00:00 giờ VN: so valid_from (00:00 UTC) với now + 7 giờ
    expect(db.productGreenEvidence.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          verificationStatus: 'APPROVED',
          validFrom: { lte: new Date('2026-11-30T12:00:00.000Z') },
          validTo: { gt: NOW },
        }),
      }),
    );
  });

  it('kiểm tra lại trong khóa: Staff vừa tính lại điểm → không tạo đánh giá trùng', async () => {
    const validFrom = new Date('2026-11-30T00:00:00.000Z');
    const { evaluations, scheduler } = setup({
      certs: [],
      evidences: [],
      effective: [{ productId: P1, validFrom, evaluatedAt: new Date('2026-11-20T00:00:00.000Z') }],
      effectiveInLock: [{ productId: P1, validFrom, evaluatedAt: NOW }],
    });
    const result = await scheduler.sweep(NOW);
    expect(result).toMatchObject({ activatedProducts: 0, reevaluatedProducts: 0 });
    expect(evaluations.evaluate).not.toHaveBeenCalled();
  });

  it('cron bỏ qua khi NODE_ENV=test (E2E gọi sweep qua API)', async () => {
    const { db, scheduler } = setup();
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    try {
      await scheduler.handleCron();
    } finally {
      process.env.NODE_ENV = previous;
    }
    expect(db.productCertification.findMany).not.toHaveBeenCalled();
  });
});
