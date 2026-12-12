import type { GreenEvaluationStatus, Prisma } from '../../../generated/prisma/client';
import { criterionWeightedScore, evidenceStartCutoff } from '../green-evaluation/green-score';

/**
 * Quy tắc hiển thị công khai — dùng chung cho danh sách, chi tiết và thả tim:
 *  - UC-04 / Bảng 3.3 bước 2: chỉ sản phẩm ACTIVE của shop ACTIVE (ẩn DRAFT, PENDING_REVIEW, HIDDEN, SUSPENDED).
 *  - FR-04: chỉ chứng nhận hiện hành, APPROVED và còn hạn được hiển thị là nhãn xanh.
 */
export const PUBLIC_PRODUCT_WHERE = {
  status: 'ACTIVE',
  shop: { status: 'ACTIVE' },
} as const satisfies Prisma.ProductWhereInput;

export const validCertificationWhere = (now: Date) =>
  ({
    currentVersion: true,
    verificationStatus: 'APPROVED',
    expiresAt: { gt: now },
  }) satisfies Prisma.ProductCertificationWhereInput;

const summary = { select: { id: true, name: true, slug: true } } as const;

/** Trường cần cho thẻ sản phẩm; chứng nhận đã lọc sẵn ở CSDL nên bản ghi PENDING/REJECTED/hết hạn không rời DB. */
export const productCardSelect = (now: Date) =>
  ({
    id: true,
    name: true,
    price: true,
    stock: true,
    greenScore: true,
    greenEvaluationStatus: true,
    favoriteCount: true,
    createdAt: true,
    shop: summary,
    category: summary,
    images: { select: { imageUrl: true }, orderBy: { sortOrder: 'asc' }, take: 1 },
    certifications: {
      where: validCertificationWhere(now),
      orderBy: [{ expiresAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        certificateNumber: true,
        expiresAt: true,
        certification: { select: { id: true, name: true, issuer: true, standardCode: true } },
      },
    },
  }) satisfies Prisma.ProductSelect;

/** Minh chứng công khai: APPROVED và đang trong thời hạn hiệu lực (đã đến ngày valid_from theo giờ VN, now < valid_to). */
export const validEvidenceWhere = (now: Date) =>
  ({
    verificationStatus: 'APPROVED',
    validFrom: { lte: evidenceStartCutoff(now) },
    validTo: { gt: now },
  }) satisfies Prisma.ProductGreenEvidenceWhereInput;

export const productDetailSelect = (now: Date) =>
  ({
    ...productCardSelect(now),
    description: true,
    images: { select: { id: true, imageUrl: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } },
    // UC-04/UC-09: chỉ thông tin xanh đã được Staff duyệt (và còn hiệu lực) mới rời CSDL
    greenClaims: {
      where: { status: 'APPROVED' },
      orderBy: [{ reviewedAt: 'desc' }, { id: 'asc' }],
      select: { id: true, claimType: true, claimTitle: true, claimContent: true },
    },
    greenEvidences: {
      where: validEvidenceWhere(now),
      orderBy: [{ validTo: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        source: true,
        description: true,
        validTo: true,
        criterion: { select: { code: true, name: true } },
      },
    },
    greenEvaluations: {
      where: { status: 'PUBLISHED' },
      orderBy: { version: 'desc' },
      take: 1,
      select: {
        version: true,
        evaluatedAt: true,
        details: {
          select: {
            score: true,
            weightSnapshot: true,
            result: true,
            criterion: { select: { code: true, name: true, ruleVersion: true } },
          },
        },
      },
    },
  }) satisfies Prisma.ProductSelect;

type CardRow = Prisma.ProductGetPayload<{ select: ReturnType<typeof productCardSelect> }>;
type DetailRow = Prisma.ProductGetPayload<{ select: ReturnType<typeof productDetailSelect> }>;

export interface PublicCertification {
  /** product_certification_id */
  id: string;
  certificationId: string;
  /** standard_code, vd. FSC, GRS, ORGANIC, ISO14001 */
  code: string | null;
  name: string;
  issuer: string;
  certificateNumber: string;
  /** YYYY-MM-DD */
  expiresAt: string;
}

export interface PublicProductCard {
  id: string;
  name: string;
  /** DECIMAL(12,0) dạng chuỗi — giữ nguyên quy ước giá của API giỏ hàng/đơn hàng */
  price: string;
  stock: number;
  /** Ảnh chính: product_image có sort_order nhỏ nhất */
  imageUrl: string | null;
  shop: { id: string; name: string; slug: string };
  category: { id: string; name: string; slug: string } | null;
  approvedCertifications: PublicCertification[];
  greenScore: number | null;
  favoriteCount: number;
  isFavorited: boolean;
  createdAt: Date;
}

export interface PublicGreenClaim {
  id: string;
  type: 'RECYCLED' | 'ORGANIC' | 'LOW_CARBON';
  title: string;
  content: string;
}

export interface PublicGreenEvidence {
  id: string;
  criterionCode: string;
  criterionName: string;
  source: string | null;
  description: string | null;
  /** YYYY-MM-DD */
  validTo: string;
}

/** Cách tính Green Score đã công bố (lần đánh giá PUBLISHED mới nhất) — chỉ có khi greenScore được công khai. */
export interface PublicGreenBreakdown {
  version: number;
  ruleVersion: number | null;
  evaluatedAt: Date;
  criteria: {
    code: string;
    name: string;
    weight: number;
    score: number;
    weightedScore: number;
    result: 'PASS' | 'FAIL' | 'PARTIAL';
  }[];
}

export interface PublicProductDetail extends PublicProductCard {
  description: string;
  images: { id: string; imageUrl: string; sortOrder: number }[];
  greenClaims: PublicGreenClaim[];
  greenEvidences: PublicGreenEvidence[];
  greenBreakdown: PublicGreenBreakdown | null;
}

/**
 * Green Score chỉ công bố khi đã PUBLISHED (UC-09: "thiếu tiêu chí is_required thì không công bố") VÀ sản phẩm
 * còn ít nhất một chứng nhận hợp lệ (quy tắc chủ dự án chốt 2026-11-28). Tác vụ định kỳ GreenExpiryScheduler
 * tính lại điểm khi hồ sơ hết hạn; điều kiện chứng nhận hợp lệ ở đây vẫn giữ để điểm không hiển thị trong khoảng
 * giữa hai lượt quét. Không bao giờ suy ra 0 khi thiếu dữ liệu: trả null.
 */
export function publicGreenScore(
  score: Prisma.Decimal | null,
  status: GreenEvaluationStatus | null,
  validCertifications: number,
): number | null {
  if (score === null || status !== 'PUBLISHED' || validCertifications === 0) return null;
  return Number(score);
}

type CardSource = Omit<CardRow, 'images'> & { images: { imageUrl: string }[] };

export function toPublicProductCard(row: CardSource, isFavorited: boolean): PublicProductCard {
  const approvedCertifications = row.certifications.map((item) => ({
    id: item.id,
    certificationId: item.certification.id,
    code: item.certification.standardCode,
    name: item.certification.name,
    issuer: item.certification.issuer,
    certificateNumber: item.certificateNumber,
    expiresAt: item.expiresAt.toISOString().slice(0, 10),
  }));
  return {
    id: row.id,
    name: row.name,
    price: row.price.toString(),
    stock: row.stock,
    imageUrl: row.images[0]?.imageUrl ?? null,
    shop: row.shop,
    category: row.category,
    approvedCertifications,
    greenScore: publicGreenScore(row.greenScore, row.greenEvaluationStatus, approvedCertifications.length),
    favoriteCount: row.favoriteCount,
    isFavorited,
    createdAt: row.createdAt,
  };
}

export function toPublicProductDetail(row: DetailRow, isFavorited: boolean): PublicProductDetail {
  const card = toPublicProductCard(row, isFavorited);
  const evaluation = row.greenEvaluations[0];
  return {
    ...card,
    description: row.description,
    images: row.images,
    greenClaims: row.greenClaims.map((claim) => ({
      id: claim.id,
      type: claim.claimType,
      title: claim.claimTitle,
      content: claim.claimContent,
    })),
    greenEvidences: row.greenEvidences.map((evidence) => ({
      id: evidence.id,
      criterionCode: evidence.criterion.code,
      criterionName: evidence.criterion.name,
      source: evidence.source,
      description: evidence.description,
      validTo: evidence.validTo.toISOString().slice(0, 10),
    })),
    // Cùng quy tắc với greenScore: không có điểm công khai → không có bảng điểm
    greenBreakdown:
      card.greenScore !== null && evaluation
        ? {
            version: evaluation.version,
            ruleVersion: evaluation.details[0]?.criterion.ruleVersion ?? null,
            evaluatedAt: evaluation.evaluatedAt,
            criteria: evaluation.details
              .map((detail) => ({
                code: detail.criterion.code,
                name: detail.criterion.name,
                weight: Number(detail.weightSnapshot),
                score: Number(detail.score),
                weightedScore: criterionWeightedScore(Number(detail.score), Number(detail.weightSnapshot)),
                result: detail.result,
              }))
              .sort((a, b) => a.code.localeCompare(b.code)),
          }
        : null,
  };
}
