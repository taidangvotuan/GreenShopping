import { BadRequestException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../src/common/interfaces/authenticated-request.interface';
import type { SubmitCertificationDto, SubmitEvidenceDto } from '../../src/modules/shop-product/certifications/dto/submit-certification.dto';
import { GreenDossierService } from '../../src/modules/shop-product/certifications/green-dossier.service';
import type { GreenEvaluationService } from '../../src/modules/shop-product/green-evaluation/green-evaluation.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const SELLER: AuthenticatedUser = {
  userId: '0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  email: 'seller@test.vn',
  roles: ['SELLER'],
  permissions: [],
  jti: 'jti',
  tokenExpiresAt: new Date(),
};
const PRODUCT_ID = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

/** 15/12/2026 theo giờ Việt Nam (UTC+7): 00:30, 06:59 (còn là 14/12 theo UTC) và 07:00 (đã sang 15/12 UTC). */
const MOMENTS = {
  '00:30': new Date('2026-12-14T17:30:00.000Z'),
  '06:59': new Date('2026-12-14T23:59:00.000Z'),
  '07:00': new Date('2026-12-15T00:00:00.000Z'),
};
const TODAY = '2026-12-15';
const TOMORROW = '2026-12-16';

function setup() {
  // Qua được kiểm tra ngày thì service mở giao dịch ghi CSDL; chỉ cần biết đã tới bước đó.
  const db = { $transaction: jest.fn().mockResolvedValue('saved') };
  const service = new GreenDossierService(db as unknown as PrismaService, {} as GreenEvaluationService);
  return { service, db };
}

const certification = (issuedAt: string, expiresAt: string) =>
  ({
    certificationId: 'cert-type',
    certificateNumber: 'GS-09',
    issuedAt,
    expiresAt,
    documentUrl: 'https://example.com/chung-nhan.pdf',
  }) as SubmitCertificationDto;

const evidence = (validFrom: string, validTo: string) =>
  ({ criterionId: 'criterion', validFrom, validTo, documentUrl: 'https://example.com/minh-chung.pdf' }) as SubmitEvidenceDto;

/**
 * GS-09: so ngày lịch theo giờ Việt Nam. Trước đây API so mốc 00:00 UTC của ngày với thời điểm hiện tại, nên một
 * hồ sơ hết hạn "hôm nay" được nhận trước 07:00 và bị chặn từ 07:00. Ngày cấp / ngày bắt đầu vẫn tự do
 * (quyết định 12/12/2026).
 */
describe.each(Object.entries(MOMENTS))('GS-09: ngày hồ sơ xanh lúc %s ngày 15/12 giờ Việt Nam', (_label, now) => {
  it('chứng nhận cấp hôm nay, hết hạn năm sau → hợp lệ', async () => {
    const { service, db } = setup();
    await expect(service.submitCertification(SELLER, PRODUCT_ID, certification(TODAY, '2027-12-15'), undefined, now))
      .resolves.toBe('saved');
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it('chứng nhận hết hạn ngày mai → hợp lệ; hết hạn hôm nay → bị chặn', async () => {
    const { service, db } = setup();
    await expect(service.submitCertification(SELLER, PRODUCT_ID, certification('2025-01-01', TOMORROW), undefined, now))
      .resolves.toBe('saved');
    await expect(service.submitCertification(SELLER, PRODUCT_ID, certification('2025-01-01', TODAY), undefined, now))
      .rejects.toThrow(new BadRequestException('Chứng nhận đã hết hạn, không thể khai báo'));
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it('minh chứng bắt đầu hôm nay, hết hiệu lực ngày mai → hợp lệ; hết hiệu lực hôm nay → bị chặn', async () => {
    const { service, db } = setup();
    await expect(service.submitEvidence(SELLER, PRODUCT_ID, evidence(TODAY, TOMORROW), undefined, now))
      .resolves.toBe('saved');
    await expect(service.submitEvidence(SELLER, PRODUCT_ID, evidence('2025-01-01', TODAY), undefined, now))
      .rejects.toThrow(new BadRequestException('Minh chứng đã hết hiệu lực, không thể khai báo'));
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });
});
