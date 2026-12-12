/**
 * Lõi tính Green Score (UC-09, Bảng 3.2 bước 6) — HÀM THUẦN, không truy cập CSDL để kiểm thử đơn vị trực tiếp.
 *
 *   Green Score = Σ (điểm tiêu chí × trọng số) / Σ trọng số tiêu chí đang áp dụng
 *
 *  - "Còn hiệu lực": đã đến ngày valid_from (theo lịch Việt Nam) và now < valid_to (cùng quy ước expires_at > now
 *    của chứng nhận). Minh chứng có ngày bắt đầu ở tương lai chỉ được tính vào điểm công bố từ ngày đó; điểm dự
 *    kiến (UC-11) tính luôn để Seller thấy trước.
 *  - Minh chứng khớp tiêu chí theo `code` ổn định giữa các rule_version.
 *  - Thiếu minh chứng cho tiêu chí is_required → INCOMPLETE, score = null (không công bố).
 *  - Minh chứng còn hiệu lực dùng điểm Staff chấm; lượt duyệt cũ chưa có điểm vẫn tính 100.
 *  - Không có bộ tiêu chí đang áp dụng → INCOMPLETE với giải thích, không ném lỗi (sản phẩm vẫn được duyệt bán).
 *  - Số học theo phần trăm (×100) bằng số nguyên → không sai số dấu phẩy động; điểm làm tròn 2 chữ số.
 */

export const SCORING_RULE_TYPES = ['BINARY_EVIDENCE'] as const;
export type ScoringRuleType = (typeof SCORING_RULE_TYPES)[number];
export const DEFAULT_SCORING_RULE = { type: 'BINARY_EVIDENCE' } as const satisfies { type: ScoringRuleType };

export interface CriterionInput {
  id: string;
  code: string;
  name: string;
  /** 0 < weight <= 100, tối đa 2 chữ số thập phân */
  weight: number;
  isRequired: boolean;
  ruleVersion: number;
}

export type EvidenceStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export interface EvidenceInput {
  id: string;
  criterionCode: string;
  status: EvidenceStatus;
  validFrom: Date;
  validTo: Date;
  submittedAt?: Date;
  verifiedScore?: number | null;
}

export interface CriterionScore {
  criterionId: string;
  code: string;
  name: string;
  weight: number;
  isRequired: boolean;
  result: 'PASS' | 'FAIL' | 'PARTIAL';
  /** Điểm của tiêu chí 0–100. */
  score: number;
  /** Số điểm đóng góp theo trọng số, làm tròn 2 chữ số. */
  weightedScore: number;
  /** Minh chứng làm căn cứ, nếu còn hiệu lực. */
  evidenceId: string | null;
  /** true khi đạt nhờ minh chứng còn chờ duyệt (chỉ có ở chế độ dự kiến) */
  pending: boolean;
  /**
   * Ngày bắt đầu hiệu lực (YYYY-MM-DD) khi minh chứng của tiêu chí chưa đến ngày hiệu lực: ở chế độ dự kiến là
   * minh chứng đang được tính; ở điểm công bố là minh chứng đã duyệt nhưng chưa được tính. null nếu không có.
   */
  startsOn: string | null;
  explanation: string;
}

export interface GreenScoreResult {
  status: 'PUBLISHED' | 'INCOMPLETE';
  /** Điểm công bố; null khi INCOMPLETE */
  score: number | null;
  /** Điểm theo trọng số kể cả khi INCOMPLETE — chỉ để hiển thị dự kiến, KHÔNG công bố */
  weightedScore: number | null;
  ruleVersion: number | null;
  totalWeight: number;
  achievedWeight: number;
  missingRequired: { code: string; name: string }[];
  details: CriterionScore[];
  explanation: string;
}

export interface ComputeOptions {
  /**
   * Chế độ "Green Score dự kiến" (UC-11): minh chứng PENDING chưa hết hạn được coi như sẽ đạt, và minh chứng
   * chưa đến ngày bắt đầu hiệu lực cũng được tính.
   */
  includePending?: boolean;
}

const cents = (value: number) => Math.round(value * 100);
const fromCents = (value: number) => value / 100;

export function criterionWeightedScore(score: number, weight: number): number {
  return fromCents(Math.round((cents(weight) * cents(score)) / 10_000));
}

export const formatDate = (date: Date) => {
  const iso = date.toISOString().slice(0, 10);
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
};

/** Việt Nam dùng UTC+7 cố định (không đổi giờ mùa hè). */
const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Mốc so sánh cho cột valid_from (DATE, lưu 00:00 UTC): ngày D bắt đầu hiệu lực lúc 00:00 giờ Việt Nam,
 * tức valid_from <= now + 7 giờ. Dùng được cả trong điều kiện `lte` của Prisma.
 */
export function evidenceStartCutoff(now: Date): Date {
  return new Date(now.getTime() + VIETNAM_UTC_OFFSET_MS);
}

/** Đã đến ngày bắt đầu hiệu lực (theo lịch Việt Nam). */
export function hasStarted(evidence: Pick<EvidenceInput, 'validFrom'>, now: Date) {
  return evidence.validFrom.getTime() <= evidenceStartCutoff(now).getTime();
}

export function isWithinValidity(evidence: Pick<EvidenceInput, 'validFrom' | 'validTo'>, now: Date) {
  return hasStarted(evidence, now) && evidence.validTo.getTime() > now.getTime();
}

const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/** Ưu tiên minh chứng đã duyệt, đã có hiệu lực, đã chấm điểm, có hạn xa nhất, rồi nộp mới nhất. */
function pickEvidence(candidates: EvidenceInput[], now: Date): EvidenceInput | null {
  return (
    [...candidates].sort(
      (a, b) =>
        Number(b.status === 'APPROVED') - Number(a.status === 'APPROVED') ||
        Number(hasStarted(b, now)) - Number(hasStarted(a, now)) ||
        Number(b.verifiedScore != null) - Number(a.verifiedScore != null) ||
        b.validTo.getTime() - a.validTo.getTime() ||
        (b.submittedAt?.getTime() ?? 0) - (a.submittedAt?.getTime() ?? 0) ||
        a.id.localeCompare(b.id),
    )[0] ?? null
  );
}

const formatIsoDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function explainCriterion(evidence: EvidenceInput | null, notYetCounted: EvidenceInput | null, now: Date): string {
  if (evidence) {
    const state = evidence.status === 'PENDING' ? 'Minh chứng đang chờ duyệt' : 'Minh chứng đã được duyệt';
    return hasStarted(evidence, now)
      ? `${state}, hiệu lực đến ${formatDate(evidence.validTo)}.`
      : `${state}, hiệu lực từ ${formatDate(evidence.validFrom)} đến ${formatDate(evidence.validTo)}; ` +
          `được tính vào Green Score công bố từ ${formatDate(evidence.validFrom)}.`;
  }
  if (notYetCounted) {
    return (
      `Minh chứng đã được duyệt nhưng chưa đến ngày hiệu lực (từ ${formatDate(notYetCounted.validFrom)}); ` +
      'hệ thống tự tính lại Green Score vào ngày đó.'
    );
  }
  return 'Chưa có minh chứng được duyệt còn hiệu lực.';
}

export function computeGreenScore(
  criteria: CriterionInput[],
  evidences: EvidenceInput[],
  now: Date,
  options: ComputeOptions = {},
): GreenScoreResult {
  const accepted = new Set<EvidenceStatus>(options.includePending ? ['APPROVED', 'PENDING'] : ['APPROVED']);
  const unexpired = evidences.filter((item) => accepted.has(item.status) && item.validTo.getTime() > now.getTime());
  const usable = options.includePending ? unexpired : unexpired.filter((item) => hasStarted(item, now));
  /** Điểm công bố: minh chứng đã duyệt nhưng chưa đến ngày hiệu lực — không tính điểm, chỉ để giải thích. */
  const upcoming = options.includePending ? [] : unexpired.filter((item) => !hasStarted(item, now));

  if (criteria.length === 0) {
    return {
      status: 'INCOMPLETE',
      score: null,
      weightedScore: null,
      ruleVersion: null,
      totalWeight: 0,
      achievedWeight: 0,
      missingRequired: [],
      details: [],
      explanation: 'Chưa có bộ tiêu chí xanh đang áp dụng nên chưa thể tính Green Score.',
    };
  }

  const ordered = [...criteria].sort((a, b) => a.code.localeCompare(b.code));
  let totalCents = 0;
  let weightedTotal = 0;
  const details = ordered.map<CriterionScore>((criterion) => {
    const weightCents = cents(criterion.weight);
    totalCents += weightCents;
    const evidence = pickEvidence(usable.filter((item) => item.criterionCode === criterion.code), now);
    const notYetCounted = evidence ? null : pickEvidence(upcoming.filter((item) => item.criterionCode === criterion.code), now);
    const pending = evidence?.status === 'PENDING';
    const score = evidence ? (evidence.verifiedScore ?? 100) : 0;
    weightedTotal += weightCents * score;
    const futureStart = evidence && !hasStarted(evidence, now) ? evidence : notYetCounted;
    return {
      criterionId: criterion.id,
      code: criterion.code,
      name: criterion.name,
      weight: fromCents(weightCents),
      isRequired: criterion.isRequired,
      result: score === 100 ? 'PASS' : score === 0 ? 'FAIL' : 'PARTIAL',
      score,
      weightedScore: criterionWeightedScore(score, criterion.weight),
      evidenceId: evidence?.id ?? null,
      pending,
      startsOn: futureStart ? isoDate(futureStart.validFrom) : null,
      explanation: explainCriterion(evidence, notYetCounted, now),
    };
  });

  const weightedScore = totalCents === 0 ? 0 : fromCents(Math.round((weightedTotal * 100) / totalCents));
  const achievedWeight = fromCents(Math.round(weightedTotal / 100));
  const missingDetails = details.filter((item) => item.isRequired && item.evidenceId === null);
  const missingRequired = missingDetails.map(({ code, name }) => ({ code, name }));
  const status = missingRequired.length ? 'INCOMPLETE' : 'PUBLISHED';
  const ruleVersion = Math.max(...ordered.map((item) => item.ruleVersion));
  const documented = details.filter((item) => item.evidenceId !== null).length;

  const summary =
    `Bộ tiêu chí v${ruleVersion}: có minh chứng cho ${documented}/${details.length} tiêu chí, ` +
    `${achievedWeight}/${fromCents(totalCents)} điểm theo trọng số`;
  const explanation =
    status === 'PUBLISHED'
      ? `${summary} → Green Score ${weightedScore}/100.`
      : `${summary}. Thiếu tiêu chí bắt buộc: ${missingDetails
          .map((item) => (item.startsOn ? `${item.name} (minh chứng có hiệu lực từ ${formatIsoDate(item.startsOn)})` : item.name))
          .join(', ')} → chưa công bố Green Score.`;

  return {
    status,
    score: status === 'PUBLISHED' ? weightedScore : null,
    weightedScore,
    ruleVersion,
    totalWeight: fromCents(totalCents),
    achievedWeight,
    missingRequired,
    details,
    explanation,
  };
}

/** UC-20: tổng trọng số bộ tiêu chí (theo phần trăm nguyên) phải đúng bằng 100. */
export function totalWeightIsHundred(weights: number[]): boolean {
  return weights.reduce((sum, weight) => sum + cents(weight), 0) === 10_000;
}
