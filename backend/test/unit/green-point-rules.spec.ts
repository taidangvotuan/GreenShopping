import {
  allocateSpentPoints,
  computeEarnedPoints,
  DEFAULT_POINT_RULE,
  describeEarn,
  GreenPointRulesService,
} from '../../src/modules/green-coins/points/green-point-rules.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const rule = DEFAULT_POINT_RULE; // 1 điểm / 10.000 ₫, ×1,5 giao xanh, +5 bao bì xanh

describe('computeEarnedPoints — quy tắc tích điểm UC-08', () => {
  const base = { subtotal: 259_000, voucherDiscount: 0, pointDiscount: 0, ecoPackaging: false };

  it('giao tiêu chuẩn: 1 điểm cho mỗi 10.000 ₫ tiền hàng thực trả (làm tròn xuống)', () => {
    expect(computeEarnedPoints(rule, { ...base, shippingMethod: 'STANDARD' })).toEqual({
      paidGoods: 259_000,
      basePoints: 25,
      greenBonus: 0,
      packagingBonus: 0,
      points: 25,
    });
  });

  it('giao xanh nhân 1,5 (làm tròn xuống), bao bì xanh cộng 5', () => {
    const result = computeEarnedPoints(rule, { ...base, shippingMethod: 'GREEN', ecoPackaging: true });
    expect(result).toMatchObject({ basePoints: 25, greenBonus: 12, packagingBonus: 5, points: 42 });
    expect(describeEarn(result)).toBe('Giao thành công: 25 điểm gốc, +12 giao xanh, +5 bao bì xanh');
  });

  it('không tích điểm trên phần trả bằng voucher hoặc điểm', () => {
    expect(
      computeEarnedPoints(rule, {
        ...base,
        voucherDiscount: 50_000,
        pointDiscount: 9_000,
        shippingMethod: 'STANDARD',
      }).points,
    ).toBe(20);
  });

  it('đơn được giảm toàn bộ → 0 điểm (không âm)', () => {
    expect(
      computeEarnedPoints(rule, { ...base, voucherDiscount: 300_000, shippingMethod: 'GREEN' }).points,
    ).toBe(0);
  });
});

describe('allocateSpentPoints — hoàn đúng phần điểm của đơn con bị hủy', () => {
  it('chia lũy kế theo id: tổng các phần bằng số điểm đã dùng dù point_discount lẻ', () => {
    // 3 điểm = 300 ₫ chia theo tiền: 150 ₫ / 150 ₫ → không chia hết cho 100 ₫
    const allocation = allocateSpentPoints([
      { id: 'b-sub', pointDiscount: 150 },
      { id: 'a-sub', pointDiscount: 150 },
    ]);
    expect(allocation.get('a-sub')).toBe(1);
    expect(allocation.get('b-sub')).toBe(2);
    expect([...allocation.values()].reduce((sum, value) => sum + value, 0)).toBe(3);
  });

  it('kết quả không phụ thuộc thứ tự đầu vào', () => {
    const subOrders = [
      { id: 'c', pointDiscount: 33_366 },
      { id: 'a', pointDiscount: 33_367 },
      { id: 'b', pointDiscount: 33_267 },
    ];
    expect(allocateSpentPoints(subOrders)).toEqual(allocateSpentPoints(subOrders.toReversed()));
    expect([...allocateSpentPoints(subOrders).values()].reduce((sum, value) => sum + value, 0)).toBe(1_000);
  });

  it('đơn con không dùng điểm → 0', () => {
    expect(allocateSpentPoints([{ id: 'a', pointDiscount: 0 }]).get('a')).toBe(0);
  });
});

describe('GreenPointRulesService', () => {
  it('chưa có quy tắc trong CSDL → dùng mặc định (id null)', async () => {
    const db = { greenPointRule: { findFirst: jest.fn().mockResolvedValue(null) } };
    const service = new GreenPointRulesService(db as unknown as PrismaService);
    await expect(service.active()).resolves.toEqual({ id: null, version: null, ...DEFAULT_POINT_RULE });
  });

  it('công bố quy tắc mới: đóng phiên bản đang áp dụng, tạo version + 1, ghi audit log', async () => {
    const tx = {
      $queryRaw: jest.fn(),
      greenPointRule: {
        findFirst: jest.fn().mockResolvedValue({ id: 'rule-1', version: 1, ...DEFAULT_POINT_RULE }),
        updateMany: jest.fn(),
        create: jest.fn((args: { data: Record<string, unknown> }) => ({ id: 'rule-2', ...args.data })),
      },
      auditLog: { create: jest.fn() },
    };
    const db = { $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)) };
    const service = new GreenPointRulesService(db as unknown as PrismaService);

    const created = await service.publish('admin-1', {
      vndPerPoint: 5_000,
      greenMultiplierPct: 200,
      ecoPackagingBonus: 10,
    });

    expect(tx.greenPointRule.updateMany).toHaveBeenCalledWith({
      where: { isActive: true },
      data: { isActive: false, effectiveTo: expect.any(Date) },
    });
    expect(created).toMatchObject({ version: 2, vndPerPoint: 5_000, isActive: true, updatedById: 'admin-1' });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'GREEN_POINT_RULE_PUBLISH',
        oldValue: expect.objectContaining({ version: 1 }),
        newValue: expect.objectContaining({ version: 2 }),
      }),
    });
  });
});
