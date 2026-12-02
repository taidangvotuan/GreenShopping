import { BadRequestException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../src/common/interfaces/authenticated-request.interface';
import type { PublishGreenCriteriaDto } from '../../src/modules/shop-product/green-evaluation/dto/publish-green-criteria.dto';
import { GreenCriteriaService } from '../../src/modules/shop-product/green-evaluation/green-criteria.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const ADMIN: AuthenticatedUser = {
  userId: '0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  email: 'admin@test.vn',
  roles: ['ADMIN'],
  permissions: [],
  jti: 'jti',
  tokenExpiresAt: new Date(),
};

const dto = (weights: number[], codes = ['MATERIAL', 'PACKAGING', 'CARBON']): PublishGreenCriteriaDto => ({
  criteria: weights.map((weight, index) => ({
    code: codes[index],
    name: `Tiêu chí ${codes[index]}`,
    weight,
    isRequired: index === 0,
  })),
});

function setup(maxVersion: number | null = 2) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    greenCriterion: {
      findMany: jest.fn().mockResolvedValue([
        { ruleVersion: 2, code: 'MATERIAL', weight: 60, isRequired: true },
        { ruleVersion: 2, code: 'PACKAGING', weight: 40, isRequired: false },
      ]),
      aggregate: jest.fn().mockResolvedValue({ _max: { ruleVersion: maxVersion } }),
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      createMany: jest.fn().mockResolvedValue({ count: 3 }),
    },
    auditLog: { create: jest.fn() },
  };
  const db = {
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    greenCriterion: { findMany: jest.fn().mockResolvedValue([]) },
  };
  return { tx, db, service: new GreenCriteriaService(db as unknown as PrismaService) };
}

describe('GreenCriteriaService.publish — bộ tiêu chí có phiên bản (UC-20)', () => {
  it('tổng trọng số khác 100 → 400, không mở transaction', async () => {
    const { db, service } = setup();
    await expect(service.publish(ADMIN, dto([50, 30, 10]))).rejects.toThrow(
      new BadRequestException('Tổng trọng số các tiêu chí phải bằng 100 (hiện là 90)'),
    );
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('mã tiêu chí trùng → 400', async () => {
    const { db, service } = setup();
    await expect(service.publish(ADMIN, dto([50, 50], ['MATERIAL', 'MATERIAL']))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('khóa bảng, ĐÓNG phiên bản cũ (is_active=false, effective_to) rồi TẠO bộ mới rule_version = max + 1', async () => {
    const { tx, service } = setup(2);
    await service.publish(ADMIN, dto([50, 30, 20]));

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1); // SELECT ... FOR UPDATE trước mọi thao tác
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.greenCriterion.updateMany.mock.invocationCallOrder[0]);
    const closed = tx.greenCriterion.updateMany.mock.calls[0][0];
    expect(closed.where).toEqual({ isActive: true });
    expect(closed.data).toEqual({ isActive: false, effectiveTo: expect.any(Date) });

    const created = tx.greenCriterion.createMany.mock.calls[0][0].data;
    expect(created).toHaveLength(3);
    expect(created.every((row: { ruleVersion: number }) => row.ruleVersion === 3)).toBe(true);
    expect(created[0]).toMatchObject({
      code: 'MATERIAL',
      weight: 50,
      isRequired: true,
      isActive: true,
      updatedById: ADMIN.userId,
      scoringRule: { type: 'BINARY_EVIDENCE' },
      effectiveFrom: closed.data.effectiveTo,
    });
    // Không UPDATE nội dung dòng cũ → GreenEvaluationDetail lịch sử không bị sai lệch
    expect(Object.keys(closed.data).sort()).toEqual(['effectiveTo', 'isActive']);
  });

  it('lần công bố đầu tiên → rule_version = 1; audit log ghi bộ cũ/mới', async () => {
    const { tx, service } = setup(null);
    tx.greenCriterion.findMany.mockResolvedValue([]);
    await service.publish(ADMIN, dto([100], ['MATERIAL']));
    expect(tx.greenCriterion.createMany.mock.calls[0][0].data[0].ruleVersion).toBe(1);
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'GREEN_CRITERIA_PUBLISH',
        actorUserId: ADMIN.userId,
        newValue: { ruleVersion: 1, criteria: [{ code: 'MATERIAL', weight: 100, isRequired: true }] },
      }),
    });
  });
});
