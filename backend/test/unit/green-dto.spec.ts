import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ReviewGreenClaimDto,
  ReviewGreenEvidenceDto,
  ReviewGreenItemDto,
} from '../../src/modules/shop-product/certifications/dto/review-certification.dto';
import { SubmitCertificationDto } from '../../src/modules/shop-product/certifications/dto/submit-certification.dto';
import { PublishGreenCriteriaDto } from '../../src/modules/shop-product/green-evaluation/dto/publish-green-criteria.dto';
import { CreateShopDto } from '../../src/modules/shop-product/shops/dto/create-shop.dto';

async function errorsOf<T extends object>(cls: new () => T, plain: object): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, plain), { whitelist: true, forbidNonWhitelisted: true });
  const flatten = (list: typeof errors): string[] =>
    list.flatMap((error) => [...Object.values(error.constraints ?? {}), ...flatten(error.children ?? [])]);
  return flatten(errors);
}

describe('DTO kiểm duyệt — <<extend>> nhập lý do từ chối (UC-09)', () => {
  it('REJECTED thiếu / rỗng / quá ngắn review_note → lỗi; APPROVED không cần ghi chú', async () => {
    expect(await errorsOf(ReviewGreenItemDto, { decision: 'REJECTED' })).not.toHaveLength(0);
    expect(await errorsOf(ReviewGreenItemDto, { decision: 'REJECTED', reviewNote: '   ' })).not.toHaveLength(0);
    expect(await errorsOf(ReviewGreenItemDto, { decision: 'REJECTED', reviewNote: 'Sai' })).not.toHaveLength(0);
    expect(await errorsOf(ReviewGreenItemDto, { decision: 'REJECTED', reviewNote: 'Tài liệu mờ, không đọc được' })).toEqual([]);
    expect(await errorsOf(ReviewGreenItemDto, { decision: 'APPROVED' })).toEqual([]);
    expect(await errorsOf(ReviewGreenItemDto, { decision: 'NEEDS_INFO', reviewNote: 'abcdef' })).not.toHaveLength(0);
  });

  it('Tuyên bố xanh: NEEDS_INFO cũng bắt buộc phản hồi', async () => {
    expect(await errorsOf(ReviewGreenClaimDto, { decision: 'NEEDS_INFO' })).not.toHaveLength(0);
    expect(await errorsOf(ReviewGreenClaimDto, { decision: 'NEEDS_INFO', reviewNote: 'Bổ sung tỷ lệ tái chế' })).toEqual([]);
  });

  it('điểm duyệt minh chứng là số nguyên từ 0 đến 100', async () => {
    for (const score of [0, 85, 100]) {
      expect(await errorsOf(ReviewGreenEvidenceDto, { decision: 'APPROVED', score })).toEqual([]);
    }
    for (const score of [-1, 70.5, 101, '85', null]) {
      expect(await errorsOf(ReviewGreenEvidenceDto, { decision: 'APPROVED', score })).not.toHaveLength(0);
    }
    expect(await errorsOf(ReviewGreenEvidenceDto, { decision: 'APPROVED' })).toEqual([]);
    expect(await errorsOf(ReviewGreenItemDto, { decision: 'APPROVED', score: 85 })).not.toHaveLength(0);
  });
});

describe('DTO bộ tiêu chí (UC-20)', () => {
  const item = { code: 'material', name: 'Vật liệu', weight: 100, isRequired: true };
  it('mã tiêu chí được viết hoa; weight tối đa 2 chữ số thập phân, > 0; scoringRule chỉ BINARY_EVIDENCE', async () => {
    const dto = plainToInstance(PublishGreenCriteriaDto, { criteria: [item] });
    expect(dto.criteria[0].code).toBe('MATERIAL');
    expect(await errorsOf(PublishGreenCriteriaDto, { criteria: [item] })).toEqual([]);
    expect(await errorsOf(PublishGreenCriteriaDto, { criteria: [{ ...item, weight: 33.333 }] })).not.toHaveLength(0);
    expect(await errorsOf(PublishGreenCriteriaDto, { criteria: [{ ...item, weight: 0 }] })).not.toHaveLength(0);
    expect(
      await errorsOf(PublishGreenCriteriaDto, { criteria: [{ ...item, scoringRule: { type: 'MANUAL' } }] }),
    ).not.toHaveLength(0);
    expect(await errorsOf(PublishGreenCriteriaDto, { criteria: [] })).not.toHaveLength(0);
  });
});

describe('DTO shop & chứng nhận (UC-15, UC-11)', () => {
  it('đăng ký shop nhận tên và giới thiệu; slug do hệ thống tạo', async () => {
    expect(await errorsOf(CreateShopDto, { name: 'Mộc Living', description: 'Đồ dùng bền vững' })).toEqual([]);
    expect(await errorsOf(CreateShopDto, { name: 'Mộc Living', brandColor: '#2E7D32' })).not.toHaveLength(0);
    expect(await errorsOf(CreateShopDto, { name: 'Mộc Living', slug: 'Mộc Living' })).not.toHaveLength(0);
  });

  it('ngày chứng nhận phải là ngày có thật dạng YYYY-MM-DD', async () => {
    const base = {
      certificationId: '5e7a2f8c-1b3d-4c6e-8f0a-2b4c6d8e0f1a',
      certificateNumber: 'FSC-1',
      issuedAt: '2026-01-15',
      expiresAt: '2028-01-15',
      documentUrl: 'https://example.com/fsc.pdf',
    };
    expect(await errorsOf(SubmitCertificationDto, base)).toEqual([]);
    expect(await errorsOf(SubmitCertificationDto, { ...base, expiresAt: '2027-02-30' })).not.toHaveLength(0);
    expect(await errorsOf(SubmitCertificationDto, { ...base, documentUrl: 'javascript:alert(1)' })).not.toHaveLength(0);
  });
});
