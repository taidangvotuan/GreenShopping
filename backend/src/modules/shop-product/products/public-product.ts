import type { GreenEvaluationStatus, Prisma } from '../../../generated/prisma/client';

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

export const productDetailSelect = (now: Date) =>
  ({
    ...productCardSelect(now),
    description: true,
    images: { select: { id: true, imageUrl: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } },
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

export interface PublicProductDetail extends PublicProductCard {
  description: string;
  images: { id: string; imageUrl: string; sortOrder: number }[];
}

/**
 * Green Score chỉ công bố khi đã PUBLISHED (UC-09: "thiếu tiêu chí is_required thì không công bố") VÀ sản phẩm
 * còn ít nhất một chứng nhận hợp lệ. Chưa có tác vụ định kỳ tính lại điểm khi chứng nhận hết hạn → không để
 * điểm cũ tiếp tục hiển thị như nhãn xanh. Không bao giờ suy ra 0 khi thiếu dữ liệu: trả null.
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
  return { ...toPublicProductCard(row, isFavorited), description: row.description, images: row.images };
}
