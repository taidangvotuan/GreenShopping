import {
  computeGreenScore,
  totalWeightIsHundred,
  type CriterionInput,
  type EvidenceInput,
} from '../../src/modules/shop-product/green-evaluation/green-score';

const NOW = new Date('2026-11-30T05:00:00.000Z');
const day = (offset: number) => new Date(Date.UTC(2026, 10, 30 + offset));

const criteria: CriterionInput[] = [
  { id: 'c-material', code: 'MATERIAL', name: 'Vật liệu tái chế', weight: 50, isRequired: true, ruleVersion: 3 },
  { id: 'c-packaging', code: 'PACKAGING', name: 'Bao bì xanh', weight: 30, isRequired: false, ruleVersion: 3 },
  { id: 'c-carbon', code: 'CARBON', name: 'Phát thải thấp', weight: 20, isRequired: false, ruleVersion: 3 },
];

const evidence = (
  id: string,
  criterionCode: string,
  status: EvidenceInput['status'] = 'APPROVED',
  validFrom = day(-30),
  validTo = day(90),
): EvidenceInput => ({ id, criterionCode, status, validFrom, validTo });

describe('computeGreenScore — công thức Green Score (UC-09)', () => {
  it('score = tổng trọng số tiêu chí có minh chứng APPROVED còn hạn / tổng trọng số × 100', () => {
    const result = computeGreenScore(criteria, [evidence('e1', 'MATERIAL'), evidence('e2', 'PACKAGING')], NOW);
    expect(result).toMatchObject({
      status: 'PUBLISHED',
      score: 80,
      weightedScore: 80,
      totalWeight: 100,
      achievedWeight: 80,
      ruleVersion: 3,
      missingRequired: [],
    });
    expect(result.details.map((item) => [item.code, item.result, item.score, item.evidenceId])).toEqual([
      ['CARBON', 'FAIL', 0, null],
      ['MATERIAL', 'PASS', 100, 'e1'],
      ['PACKAGING', 'PASS', 100, 'e2'],
    ]);
    expect(result.explanation).toContain('Green Score 80/100');
  });

  it('thiếu tiêu chí is_required → INCOMPLETE, score = null (không công bố, không suy ra 0)', () => {
    const result = computeGreenScore(criteria, [evidence('e2', 'PACKAGING'), evidence('e3', 'CARBON')], NOW);
    expect(result.status).toBe('INCOMPLETE');
    expect(result.score).toBeNull();
    expect(result.weightedScore).toBe(50);
    expect(result.missingRequired).toEqual([{ code: 'MATERIAL', name: 'Vật liệu tái chế' }]);
    expect(result.explanation).toContain('Thiếu tiêu chí bắt buộc: Vật liệu tái chế');
  });

  it('dùng điểm đã chấm theo từng tiêu chí và áp dụng trọng số 20% cho độ bền', () => {
    const durability = { ...criteria[2], code: 'DURABILITY_REPAIR', name: 'Độ bền và khả năng sửa chữa' };
    const result = computeGreenScore(
      [criteria[0], criteria[1], durability],
      [
        { ...evidence('e1', 'MATERIAL'), verifiedScore: 0 },
        { ...evidence('e2', 'PACKAGING'), verifiedScore: 75 },
        { ...evidence('e3', durability.code), verifiedScore: 85 },
        evidence('older-unscored', durability.code, 'APPROVED', day(-30), day(120)),
      ],
      NOW,
    );

    expect(result).toMatchObject({ status: 'PUBLISHED', score: 39.5, missingRequired: [] });
    expect(result.details).toEqual([
      expect.objectContaining({ code: durability.code, score: 85, weightedScore: 17, result: 'PARTIAL', evidenceId: 'e3' }),
      expect.objectContaining({ code: 'MATERIAL', score: 0, weightedScore: 0, result: 'FAIL', evidenceId: 'e1' }),
      expect.objectContaining({ code: 'PACKAGING', score: 75, weightedScore: 22.5, result: 'PARTIAL' }),
    ]);
  });

  it('bỏ qua minh chứng PENDING/REJECTED/EXPIRED, hết hạn (valid_to <= now) hoặc chưa hiệu lực (valid_from > now)', () => {
    const result = computeGreenScore(
      criteria,
      [
        evidence('pending', 'MATERIAL', 'PENDING'),
        evidence('rejected', 'MATERIAL', 'REJECTED'),
        evidence('expired-status', 'MATERIAL', 'EXPIRED'),
        evidence('expired-date', 'PACKAGING', 'APPROVED', day(-100), day(0)),
        evidence('future', 'CARBON', 'APPROVED', day(1), day(100)),
      ],
      NOW,
    );
    expect(result.achievedWeight).toBe(0);
    expect(result.status).toBe('INCOMPLETE');
  });

  it('điểm công bố: minh chứng đã duyệt chưa đến ngày hiệu lực không được tính nhưng có giải thích và startsOn', () => {
    const result = computeGreenScore(
      criteria,
      [evidence('later', 'MATERIAL', 'APPROVED', day(31), day(400)), evidence('a1', 'PACKAGING')],
      NOW,
    );
    expect(result).toMatchObject({ status: 'INCOMPLETE', score: null, missingRequired: [{ code: 'MATERIAL' }] });
    expect(result.details.find((item) => item.code === 'MATERIAL')).toMatchObject({
      score: 0,
      evidenceId: null,
      startsOn: '2026-12-31',
      explanation: expect.stringContaining('chưa đến ngày hiệu lực (từ 31/12/2026)'),
    });
    expect(result.details.find((item) => item.code === 'PACKAGING')?.startsOn).toBeNull();
    expect(result.explanation).toContain('Vật liệu tái chế (minh chứng có hiệu lực từ 31/12/2026)');
  });

  it('ngày bắt đầu hiệu lực tính theo lịch Việt Nam: ngày D có hiệu lực từ 00:00 giờ VN (17:00 UTC hôm trước)', () => {
    const startsOnDec1 = [evidence('m', 'MATERIAL', 'APPROVED', day(1), day(400))]; // valid_from = 01/12/2026
    expect(computeGreenScore(criteria, startsOnDec1, new Date('2026-11-30T16:59:59.000Z')).status).toBe('INCOMPLETE');
    expect(computeGreenScore(criteria, startsOnDec1, new Date('2026-11-30T17:00:00.000Z')).status).toBe('PUBLISHED');
  });

  it('chế độ dự kiến tính cả minh chứng có ngày bắt đầu ở tương lai (chờ duyệt hoặc đã duyệt) và ghi startsOn', () => {
    const result = computeGreenScore(
      criteria,
      [evidence('p-later', 'MATERIAL', 'PENDING', day(31), day(400)), evidence('a-later', 'CARBON', 'APPROVED', day(5), day(400))],
      NOW,
      { includePending: true },
    );
    expect(result).toMatchObject({ status: 'PUBLISHED', score: 70, missingRequired: [] });
    expect(result.details.find((item) => item.code === 'MATERIAL')).toMatchObject({
      pending: true,
      evidenceId: 'p-later',
      startsOn: '2026-12-31',
      explanation: expect.stringContaining('được tính vào Green Score công bố từ 31/12/2026'),
    });
    expect(result.details.find((item) => item.code === 'CARBON')).toMatchObject({ evidenceId: 'a-later', startsOn: '2026-12-05' });
  });

  it('chế độ dự kiến (includePending) coi minh chứng PENDING còn hạn là đạt và đánh dấu pending', () => {
    const result = computeGreenScore(
      criteria,
      [evidence('p1', 'MATERIAL', 'PENDING'), evidence('a1', 'PACKAGING')],
      NOW,
      { includePending: true },
    );
    expect(result).toMatchObject({ status: 'PUBLISHED', score: 80 });
    expect(result.details.find((item) => item.code === 'MATERIAL')).toMatchObject({ pending: true, evidenceId: 'p1' });
  });

  it('nhiều minh chứng cùng tiêu chí: ưu tiên APPROVED, rồi hạn xa nhất', () => {
    const result = computeGreenScore(
      criteria,
      [
        evidence('short', 'MATERIAL', 'APPROVED', day(-10), day(10)),
        evidence('long', 'MATERIAL', 'APPROVED', day(-10), day(300)),
        evidence('pending', 'MATERIAL', 'PENDING', day(-10), day(900)),
      ],
      NOW,
      { includePending: true },
    );
    expect(result.details.find((item) => item.code === 'MATERIAL')?.evidenceId).toBe('long');
  });

  it('minh chứng khớp tiêu chí theo mã ổn định (đổi rule_version không cần nộp lại)', () => {
    const v4 = criteria.map((item) => ({ ...item, id: `${item.id}-v4`, ruleVersion: 4 }));
    const result = computeGreenScore(v4, [evidence('e1', 'MATERIAL')], NOW);
    expect(result).toMatchObject({ status: 'PUBLISHED', score: 50, ruleVersion: 4 });
    expect(result.details.find((item) => item.code === 'MATERIAL')?.criterionId).toBe('c-material-v4');
  });

  it('làm tròn 2 chữ số bằng số học nguyên (33.33 + 33.33 + 33.34)', () => {
    const thirds: CriterionInput[] = [
      { id: 'a', code: 'A', name: 'A', weight: 33.33, isRequired: false, ruleVersion: 1 },
      { id: 'b', code: 'B', name: 'B', weight: 33.33, isRequired: false, ruleVersion: 1 },
      { id: 'c', code: 'C', name: 'C', weight: 33.34, isRequired: false, ruleVersion: 1 },
    ];
    expect(computeGreenScore(thirds, [evidence('e', 'A')], NOW).score).toBe(33.33);
    expect(computeGreenScore(thirds, [evidence('e', 'A'), evidence('f', 'C')], NOW).score).toBe(66.67);
  });

  it('chưa có bộ tiêu chí đang áp dụng → INCOMPLETE kèm giải thích, không ném lỗi', () => {
    const result = computeGreenScore([], [evidence('e1', 'MATERIAL')], NOW);
    expect(result).toMatchObject({ status: 'INCOMPLETE', score: null, ruleVersion: null, details: [] });
    expect(result.explanation).toContain('Chưa có bộ tiêu chí');
  });
});

describe('totalWeightIsHundred — tổng trọng số bộ tiêu chí (UC-20)', () => {
  it.each([
    [[50, 30, 20], true],
    [[33.33, 33.33, 33.34], true],
    [[0.1, 0.2, 99.7], true],
    [[50, 30, 10], false],
    [[50, 30, 20.01], false],
  ])('%j → %s', (weights, expected) => {
    expect(totalWeightIsHundred(weights)).toBe(expected);
  });
});
