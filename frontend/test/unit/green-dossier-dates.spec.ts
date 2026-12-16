import { certificationSubmitSchema, evidenceSubmitSchema } from '../../src/features/shop-product/schemas';

/** 15/12/2026 theo giờ Việt Nam (UTC+7): 00:30, 06:59 (còn là 14/12 theo UTC) và 07:00 (đã sang 15/12 UTC). */
const MOMENTS: [string, string][] = [
  ['00:30', '2026-12-14T17:30:00.000Z'],
  ['06:59', '2026-12-14T23:59:00.000Z'],
  ['07:00', '2026-12-15T00:00:00.000Z'],
];
const TODAY = '2026-12-15';
const TOMORROW = '2026-12-16';

const certification = (issuedAt: string, expiresAt: string) => ({
  certificationId: 'cert-type',
  certificateNumber: 'GS-09',
  issuedAt,
  expiresAt,
  documentUrl: 'https://example.com/chung-nhan.pdf',
});
const evidence = (validFrom: string, validTo: string) => ({
  criterionId: 'criterion',
  documentUrl: 'https://example.com/minh-chung.pdf',
  description: '',
  source: '',
  validFrom,
  validTo,
});
const errorPaths = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => issue.path.join('.')) ?? [];

/** GS-09: form so ngày lịch theo giờ Việt Nam, không theo ngày UTC của trình duyệt. */
describe.each(MOMENTS)('GS-09: form hồ sơ xanh lúc %s ngày 15/12 giờ Việt Nam', (_label, instant) => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(instant)));
  afterEach(() => jest.useRealTimers());

  it('chứng nhận cấp hôm nay, hết hạn năm sau → hợp lệ', () => {
    expect(certificationSubmitSchema.safeParse(certification(TODAY, '2027-12-15')).success).toBe(true);
  });

  it('chứng nhận hết hạn ngày mai → hợp lệ; hết hạn hôm nay → báo đã hết hạn', () => {
    expect(certificationSubmitSchema.safeParse(certification('2025-01-01', TOMORROW)).success).toBe(true);
    expect(errorPaths(certificationSubmitSchema.safeParse(certification('2025-01-01', TODAY)))).toEqual(['expiresAt']);
  });

  it('minh chứng hết hiệu lực ngày mai → hợp lệ; hết hiệu lực hôm nay → báo đã hết hiệu lực', () => {
    expect(evidenceSubmitSchema.safeParse(evidence(TODAY, TOMORROW)).success).toBe(true);
    expect(errorPaths(evidenceSubmitSchema.safeParse(evidence('2025-01-01', TODAY)))).toEqual(['validTo']);
  });
});
