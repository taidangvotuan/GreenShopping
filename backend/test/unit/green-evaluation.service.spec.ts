import { NotFoundException } from '@nestjs/common';
import {
  GreenEvaluationService,
  lockProduct,
} from '../../src/modules/shop-product/green-evaluation/green-evaluation.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const PRODUCT_ID = '1f6cf027-8a54-498a-89e9-f0fdc6e4b236';
const STAFF_ID = '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11';
const NOW = new Date('2026-11-30T05:00:00.000Z');

function setup(lastVersion: number | null) {
  const tx = {
    greenCriterion: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'c1', code: 'MATERIAL', name: 'Vật liệu', weight: 60, isRequired: true, ruleVersion: 2 },
        { id: 'c2', code: 'PACKAGING', name: 'Bao bì', weight: 40, isRequired: false, ruleVersion: 2 },
      ]),
    },
    productGreenEvidence: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'e1',
          verificationStatus: 'APPROVED',
          validFrom: new Date('2026-01-01'),
          validTo: new Date('2027-01-01'),
          submittedAt: new Date('2026-01-01'),
          criterion: { code: 'MATERIAL' },
        },
      ]),
    },
    greenEvaluation: {
      findFirst: jest.fn().mockResolvedValue(lastVersion === null ? null : { version: lastVersion }),
      updateMany: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'eval-new' }),
    },
    product: { update: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  return { tx, service: new GreenEvaluationService({} as PrismaService) };
}

describe('GreenEvaluationService.evaluate — versioning GreenEvaluation (UC-09)', () => {
  it('version tăng dần, phiên bản trước → SUPERSEDED, lưu detail + weight_snapshot, cập nhật Product', async () => {
    const { tx, service } = setup(3);
    const result = await service.evaluate(tx as never, PRODUCT_ID, STAFF_ID, NOW);

    expect(result).toMatchObject({ id: 'eval-new', version: 4, score: 60, status: 'PUBLISHED' });
    expect(tx.greenEvaluation.updateMany).toHaveBeenCalledWith({
      where: { productId: PRODUCT_ID, status: { not: 'SUPERSEDED' } },
      data: { status: 'SUPERSEDED' },
    });
    expect(tx.greenEvaluation.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.greenEvaluation.create.mock.invocationCallOrder[0],
    );
    const created = tx.greenEvaluation.create.mock.calls[0][0].data;
    expect(created).toMatchObject({ productId: PRODUCT_ID, evaluatedById: STAFF_ID, version: 4, score: 60 });
    expect(created.details.create).toEqual([
      expect.objectContaining({ criterionId: 'c1', result: 'PASS', score: 100, weightSnapshot: 60, evidenceId: 'e1' }),
      expect.objectContaining({ criterionId: 'c2', result: 'FAIL', score: 0, weightSnapshot: 40, evidenceId: null }),
    ]);
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: PRODUCT_ID },
      data: { greenScore: 60, greenEvaluationStatus: 'PUBLISHED' },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'GREEN_EVALUATION_CREATE', entityId: PRODUCT_ID }),
    });
  });

  it('lần đầu → version 1; tác vụ hệ thống ghi evaluated_by = NULL và lý do vào explanation', async () => {
    const { tx, service } = setup(null);
    tx.productGreenEvidence.findMany.mockResolvedValue([]);
    const result = await service.evaluate(tx as never, PRODUCT_ID, null, NOW, 'Hệ thống: hồ sơ hết hạn.');
    expect(result).toMatchObject({ version: 1, status: 'INCOMPLETE', score: null });
    const created = tx.greenEvaluation.create.mock.calls[0][0].data;
    expect(created.evaluatedById).toBeNull();
    expect(created.explanation.startsWith('Hệ thống: hồ sơ hết hạn.')).toBe(true);
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: PRODUCT_ID },
      data: { greenScore: null, greenEvaluationStatus: 'INCOMPLETE' },
    });
  });

  it('preview: current chỉ tính APPROVED, projected tính cả PENDING còn hạn', async () => {
    const { tx, service } = setup(null);
    tx.productGreenEvidence.findMany.mockImplementation(({ where }: { where: { verificationStatus: { in: string[] } } }) =>
      Promise.resolve(
        where.verificationStatus.in.includes('PENDING')
          ? [
              {
                id: 'p1',
                verificationStatus: 'PENDING',
                validFrom: new Date('2026-01-01'),
                validTo: new Date('2027-01-01'),
                submittedAt: new Date('2026-11-01'),
                criterion: { code: 'MATERIAL' },
              },
            ]
          : [],
      ),
    );
    const preview = await service.preview(PRODUCT_ID, NOW, tx as never);
    expect(preview.current).toMatchObject({ status: 'INCOMPLETE', score: null });
    expect(preview.projected).toMatchObject({ status: 'PUBLISHED', score: 60 });
    expect(preview.ruleVersion).toBe(2);
  });
});

describe('lockProduct', () => {
  it('không có dòng product → 404', async () => {
    const tx = { $queryRaw: jest.fn().mockResolvedValue([]) };
    await expect(lockProduct(tx as never, PRODUCT_ID)).rejects.toBeInstanceOf(NotFoundException);
  });
});
