import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../src/common/interfaces/authenticated-request.interface';
import { CertificationModerationService } from '../../src/modules/shop-product/certifications/certification-moderation.service';
import type { GreenEvaluationService } from '../../src/modules/shop-product/green-evaluation/green-evaluation.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const STAFF: AuthenticatedUser = {
  userId: '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11',
  email: 'staff@test.vn',
  roles: ['STAFF'],
  permissions: [],
  jti: 'jti',
  tokenExpiresAt: new Date(),
};
const PRODUCT_ID = '1f6cf027-8a54-498a-89e9-f0fdc6e4b236';
const CERT_ID = '5e7a2f8c-1b3d-4c6e-8f0a-2b4c6d8e0f1a';
const NOW = new Date('2026-11-30T05:00:00.000Z');

const certRow = {
  id: CERT_ID,
  productId: PRODUCT_ID,
  certificationId: 'type',
  certificateNumber: 'FSC-1',
  issuedAt: new Date('2026-01-01'),
  expiresAt: new Date('2027-01-01'),
  documentUrl: 'https://example.com/fsc.pdf',
  verificationStatus: 'APPROVED',
  versionNo: 1,
  currentVersion: true,
  submittedAt: NOW,
  verifiedAt: NOW,
  reviewNote: null,
  certification: { name: 'FSC', issuer: 'FSC', standardCode: 'FSC', isActive: true },
  verifiedBy: { id: STAFF.userId, fullName: 'Staff' },
};

function setup({
  productStatus = 'PENDING_REVIEW',
  itemStatus = 'PENDING',
  currentVersion = true,
  expiresAt = new Date('2027-01-01'),
  pending = [0, 0, 0],
}: {
  productStatus?: string;
  itemStatus?: string;
  currentVersion?: boolean | null;
  expiresAt?: Date;
  pending?: number[];
} = {}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ product_id: PRODUCT_ID }]),
    product: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ status: productStatus, suspendedReason: 'Lý do cũ' }),
      update: jest.fn(),
    },
    productCertification: {
      findUnique: jest.fn()
        .mockResolvedValueOnce({ productId: PRODUCT_ID })
        .mockResolvedValue({ verificationStatus: itemStatus, expiresAt, currentVersion }),
      update: jest.fn().mockResolvedValue(certRow),
      count: jest.fn().mockResolvedValue(pending[0]),
    },
    productGreenEvidence: { count: jest.fn().mockResolvedValue(pending[1]) },
    greenClaim: { count: jest.fn().mockResolvedValue(pending[2]) },
    auditLog: { create: jest.fn() },
  };
  const db = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
  const evaluations = {
    evaluate: jest.fn().mockResolvedValue({ id: 'ev', version: 2, score: 80, status: 'PUBLISHED' }),
  };
  const service = new CertificationModerationService(
    db as unknown as PrismaService,
    evaluations as unknown as GreenEvaluationService,
  );
  return { tx, evaluations, service };
}

describe('CertificationModerationService — kiểm duyệt từng hồ sơ (UC-09)', () => {
  it('duyệt hồ sơ cuối cùng → tự hoàn tất lượt: GreenEvaluation mới + PENDING_REVIEW → ACTIVE, xóa suspended_reason', async () => {
    const { tx, evaluations, service } = setup();
    const result = await service.reviewCertification(STAFF, CERT_ID, { decision: 'APPROVED' }, NOW);

    expect(tx.productCertification.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: CERT_ID },
        data: { verificationStatus: 'APPROVED', verifiedById: STAFF.userId, verifiedAt: NOW, reviewNote: null },
      }),
    );
    expect(evaluations.evaluate).toHaveBeenCalledWith(tx, PRODUCT_ID, STAFF.userId, NOW);
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: PRODUCT_ID },
      data: { status: 'ACTIVE', suspendedReason: null },
    });
    expect(result.round).toMatchObject({ completed: true, productStatus: 'ACTIVE', evaluation: { version: 2 } });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'PRODUCT_APPROVE', entityId: PRODUCT_ID }),
    });
  });

  it('còn hồ sơ PENDING → chưa tính điểm, chưa mở bán', async () => {
    const { tx, evaluations, service } = setup({ pending: [0, 1, 1] });
    const result = await service.reviewCertification(
      STAFF,
      CERT_ID,
      { decision: 'REJECTED', reviewNote: 'Số hiệu không khớp tài liệu' },
      NOW,
    );
    expect(result.round).toEqual({ completed: false, remaining: 2, productStatus: 'PENDING_REVIEW', evaluation: null });
    expect(evaluations.evaluate).not.toHaveBeenCalled();
    expect(tx.product.update).not.toHaveBeenCalled();
    expect(tx.productCertification.update.mock.calls[0][0].data.reviewNote).toBe('Số hiệu không khớp tài liệu');
  });

  it('hồ sơ đã xử lý → 409; chứng nhận đã hết hạn không được duyệt → 400', async () => {
    await expect(
      setup({ itemStatus: 'APPROVED' }).service.reviewCertification(STAFF, CERT_ID, { decision: 'APPROVED' }, NOW),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      setup({ expiresAt: new Date('2026-11-29') }).service.reviewCertification(STAFF, CERT_ID, { decision: 'APPROVED' }, NOW),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('chứng nhận cũ đã được thay thế → 409', async () => {
    const { tx, service } = setup({ currentVersion: null });
    await expect(service.reviewCertification(STAFF, CERT_ID, { decision: 'APPROVED' }, NOW)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.productCertification.update).not.toHaveBeenCalled();
  });

  it('sản phẩm DRAFT/SUSPENDED (chưa gửi duyệt) → 409, không ghi gì', async () => {
    const { tx, service } = setup({ productStatus: 'DRAFT' });
    await expect(service.reviewCertification(STAFF, CERT_ID, { decision: 'APPROVED' }, NOW)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.productCertification.update).not.toHaveBeenCalled();
  });

  it('complete: còn hồ sơ chờ duyệt → 409; hết hồ sơ → tính lại điểm, sản phẩm ACTIVE giữ nguyên trạng thái', async () => {
    await expect(setup({ productStatus: 'ACTIVE', pending: [1, 0, 0] }).service.complete(STAFF, PRODUCT_ID, NOW)).rejects.toThrow(
      'Còn 1 hồ sơ xanh chưa được duyệt',
    );
    const { tx, evaluations, service } = setup({ productStatus: 'ACTIVE' });
    await expect(service.complete(STAFF, PRODUCT_ID, NOW)).resolves.toMatchObject({
      completed: true,
      productStatus: 'ACTIVE',
    });
    expect(evaluations.evaluate).toHaveBeenCalledTimes(1);
    expect(tx.product.update).not.toHaveBeenCalled();
  });
});
