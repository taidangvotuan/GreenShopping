/** Khớp enum Prisma ở backend/prisma/schema/shop-product.prisma */
export type ProductStatus = 'DRAFT' | 'PENDING_REVIEW' | 'ACTIVE' | 'HIDDEN' | 'SUSPENDED';
export type ShopStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED';

export type ProductSort = 'newest' | 'favorite_desc' | 'price_asc' | 'price_desc';

/** Chứng nhận xanh hợp lệ: backend chỉ trả bản ghi APPROVED còn hạn (FR-04). */
export interface Certification {
  /** product_certification_id */
  id: string;
  certificationId: string;
  /** standard_code: FSC, GRS, ORGANIC, ISO14001... */
  code: string | null;
  name: string;
  issuer: string;
  certificateNumber: string;
  /** YYYY-MM-DD */
  expiresAt: string;
}

export interface ProductShopSummary {
  id: string;
  name: string;
  slug: string;
}

export interface ProductCategorySummary {
  id: string;
  name: string;
  slug: string;
}

/** Một thẻ sản phẩm của GET /products (chỉ sản phẩm ACTIVE của shop ACTIVE). */
export interface Product {
  id: string;
  name: string;
  /** DECIMAL dạng chuỗi, vd. "289000" */
  price: string;
  stock: number;
  /** Ảnh chính (ProductImage sort_order nhỏ nhất) */
  imageUrl: string | null;
  shop: ProductShopSummary;
  category: ProductCategorySummary | null;
  approvedCertifications: Certification[];
  /** null khi chưa công bố hoặc không còn chứng nhận hợp lệ — không bao giờ hiển thị thay bằng 0 */
  greenScore: number | null;
  favoriteCount: number;
  /** false với Guest */
  isFavorited: boolean;
  createdAt: string;
}

export interface ProductImage {
  id: string;
  imageUrl: string;
  sortOrder: number;
}

/** Tuyên bố xanh đã được Staff duyệt (GreenClaim APPROVED). */
export interface PublicGreenClaim {
  id: string;
  type: ClaimType;
  title: string;
  content: string;
}

/** Minh chứng đã duyệt và còn hiệu lực — không kèm đường dẫn tài liệu. */
export interface PublicGreenEvidence {
  id: string;
  criterionCode: string;
  criterionName: string;
  source: string | null;
  description: string | null;
  /** YYYY-MM-DD */
  validTo: string;
}

/** Cách tính Green Score đã công bố; null khi không có điểm công khai. */
export interface PublicGreenBreakdown {
  version: number;
  ruleVersion: number | null;
  evaluatedAt: string;
  criteria: { code: string; name: string; weight: number; result: CriterionResult; score: number; weightedScore: number }[];
}

/** GET /products/:id */
export interface ProductDetail extends Product {
  description: string;
  images: ProductImage[];
  greenClaims: PublicGreenClaim[];
  greenEvidences: PublicGreenEvidence[];
  greenBreakdown: PublicGreenBreakdown | null;
}

/** Tham số query của GET /products (khớp ProductFilterDto backend). */
export interface FilterParams {
  search?: string;
  categorySlug?: string;
  shopSlug?: string;
  hasGreenCert?: boolean;
  sortBy?: ProductSort;
  page?: number;
  limit?: number;
}

export interface ProductListMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CategoryFacet {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  productCount: number;
}

export interface ShopFacet {
  id: string;
  name: string;
  slug: string;
  productCount: number;
}

export interface ProductFacets {
  categories: CategoryFacet[];
  shops: ShopFacet[];
}

export interface ProductListResponse {
  items: Product[];
  meta: ProductListMeta;
  facets: ProductFacets;
}

/** POST /products/:id/favorite */
export interface FavoriteResponse {
  productId: string;
  isFavorited: boolean;
  favoriteCount: number;
}

// =====================================================================
// Phase 1 — quản lý danh mục, shop, sản phẩm Seller và kiểm duyệt xanh
// (khớp response của backend/src/modules/shop-product/**)
// =====================================================================

export type CategoryStatus = 'ACTIVE' | 'INACTIVE';
export type VerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
export type ClaimStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'NEEDS_INFO' | 'WITHDRAWN';
export type ClaimType = 'RECYCLED' | 'ORGANIC' | 'LOW_CARBON';
export type GreenEvaluationStatus = 'PUBLISHED' | 'INCOMPLETE' | 'SUPERSEDED';
export type CriterionResult = 'PASS' | 'FAIL' | 'PARTIAL';

export interface UserRef {
  id: string;
  fullName: string;
}

/** Phân trang chuẩn { items, meta } của các API quản lý. */
export interface Paged<T> {
  items: T[];
  meta: ProductListMeta;
}

// ---- UC-10: danh mục 2 cấp
export interface CategoryNode {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  status: CategoryStatus;
  /** Chỉ có ở GET /categories/manage */
  productCount?: number;
  children: CategoryNode[];
}

export interface CategoryInput {
  name?: string;
  slug?: string;
  parentId?: string | null;
  status?: CategoryStatus;
}

// ---- UC-20: loại chứng nhận + bộ tiêu chí xanh
export interface CertificationType {
  id: string;
  name: string;
  issuer: string;
  standardCode: string | null;
  description: string | null;
  isActive: boolean;
}

export interface ManagedCertificationType extends CertificationType {
  usageCount: number;
}

export interface CertificationTypeInput {
  name?: string;
  issuer?: string;
  standardCode?: string;
  description?: string;
  isActive?: boolean;
}

export interface GreenCriterion {
  id: string;
  code: string;
  name: string;
  description: string | null;
  weight: number;
  isRequired: boolean;
  scoringRule: { type: string };
}

export interface GreenCriteriaSet {
  ruleVersion: number | null;
  isActive: boolean;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  totalWeight: number;
  updatedBy: UserRef | null;
  criteria: GreenCriterion[];
}

export interface GreenCriterionInput {
  code: string;
  name: string;
  description?: string;
  weight: number;
  isRequired: boolean;
}

// ---- UC-15: shop
export interface Shop {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  brandColor: string | null;
  status: ShopStatus;
  rating: number;
  verifiedAt: string | null;
  /** Lý do Staff từ chối hồ sơ mở shop */
  reviewNote: string | null;
  shippingFee: string;
  /** Tỉnh/thành gửi hàng (ước lượng CO2e). */
  province: string | null;
  createdAt: string;
}

export interface OwnedShop extends Shop {
  productCounts: Partial<Record<ProductStatus, number>> & { total: number };
}

export interface ShopInput {
  name?: string;
  slug?: string;
  description?: string;
  province?: string;
  logoUrl?: string;
  brandColor?: string;
  shippingFee?: number;
}

export interface ShopApprovalItem extends Shop {
  owner: { id: string; fullName: string; email: string; phone: string | null };
}

export interface ShopReviewResult {
  shop: Shop;
}

// ---- UC-11: sản phẩm của Seller
export interface SellerProduct {
  id: string;
  shopId: string;
  name: string;
  price: string;
  stock: number;
  weightGrams: number | null;
  status: ProductStatus;
  greenScore: number | null;
  greenEvaluationStatus: GreenEvaluationStatus | null;
  suspendedReason: string | null;
  createdAt: string;
  category: ProductCategorySummary | null;
  imageUrl: string | null;
  pending: { certifications: number; evidences: number; claims: number };
}

/** POST /seller/product-images — `url` dùng trực tiếp trong ProductInput.images */
export interface UploadedProductImage {
  id: string;
  url: string;
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  byteSize: number;
}

export interface ProductInput {
  name?: string;
  description?: string;
  price?: number;
  stock?: number;
  weightGrams?: number | null;
  categoryId?: string | null;
  images?: string[];
}

/** PATCH /seller/products/:id — chỉ trường đã sửa; sửa stock thì kèm số tồn lúc mở form (GS-01). */
export interface ProductUpdateInput extends ProductInput {
  expectedStock?: number;
}

export interface CertificationRecord {
  id: string;
  productId: string;
  certificationId: string;
  certificateNumber: string;
  /** YYYY-MM-DD */
  issuedAt: string;
  /** YYYY-MM-DD */
  expiresAt: string;
  documentType: 'PDF' | 'URL';
  documentUrl: string | null;
  currentVersion: boolean | null;
  verificationStatus: VerificationStatus;
  versionNo: number;
  submittedAt: string;
  verifiedAt: string | null;
  reviewNote: string | null;
  certification: { name: string; issuer: string; standardCode: string | null; isActive: boolean };
  verifiedBy: UserRef | null;
  isExpired: boolean;
}

/** MIME do backend nhận diện từ chữ ký tệp minh chứng đã tải lên. */
export type GreenDocumentMime = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';

export interface EvidenceRecord {
  id: string;
  productId: string;
  /** URL: mở documentUrl; FILE: tải tệp qua /green-documents/evidences/:id */
  documentType: 'URL' | 'FILE';
  documentUrl: string | null;
  documentMime: GreenDocumentMime | null;
  description: string | null;
  source: string | null;
  verificationStatus: VerificationStatus;
  submittedAt: string;
  validFrom: string;
  validTo: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  verifiedScore: number | null;
  scoreGuidance: string | null;
  criterion: { id: string; code: string; name: string; ruleVersion: number; isActive: boolean; isRequired: boolean };
  reviewedBy: UserRef | null;
  isExpired: boolean;
  /** Chưa đến ngày bắt đầu hiệu lực: chưa được tính vào Green Score công bố */
  isUpcoming: boolean;
}

export interface ClaimRecord {
  id: string;
  productId: string;
  claimType: ClaimType;
  claimTitle: string;
  claimContent: string;
  evidenceUrl: string | null;
  /** Khác null khi tài liệu minh chứng là tệp đã tải lên (khi đó evidenceUrl = null) */
  evidenceMime: GreenDocumentMime | null;
  status: ClaimStatus;
  submittedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  reviewedBy: UserRef | null;
  submittedBy: UserRef;
}

export interface CriterionScore {
  criterionId: string;
  code: string;
  name: string;
  weight: number;
  isRequired: boolean;
  result: CriterionResult;
  score: number;
  weightedScore: number;
  evidenceId: string | null;
  pending: boolean;
  /** YYYY-MM-DD khi minh chứng của tiêu chí chưa đến ngày bắt đầu hiệu lực */
  startsOn: string | null;
  explanation: string;
}

export interface GreenScoreResult {
  status: 'PUBLISHED' | 'INCOMPLETE';
  score: number | null;
  weightedScore: number | null;
  ruleVersion: number | null;
  totalWeight: number;
  achievedWeight: number;
  missingRequired: { code: string; name: string }[];
  details: CriterionScore[];
  explanation: string;
}

export interface GreenScorePreview {
  ruleVersion: number | null;
  current: GreenScoreResult;
  projected: GreenScoreResult;
}

export interface EvaluationRecord {
  id: string;
  version: number;
  score: number | null;
  status: GreenEvaluationStatus;
  explanation: string;
  evaluatedAt: string;
  evaluatedBy: UserRef | null;
  details: {
    criterionId: string;
    code: string;
    name: string;
    ruleVersion: number;
    weight: number;
    score: number;
    weightedScore: number;
    result: CriterionResult;
    explanation: string | null;
    evidenceId: string | null;
  }[];
}

/** GET /seller/products/:id và GET /green-moderation/products/:id */
export interface ProductDossier {
  product: {
    id: string;
    shopId: string;
    categoryId: string | null;
    name: string;
    description: string;
    price: string;
    stock: number;
    weightGrams: number | null;
    status: ProductStatus;
    greenScore: number | null;
    greenEvaluationStatus: GreenEvaluationStatus | null;
    suspendedReason: string | null;
    createdAt: string;
    category: ProductCategorySummary | null;
    images: ProductImage[];
  };
  shop: { id: string; name: string; slug: string; status: ShopStatus; owner: UserRef & { email: string } };
  certifications: CertificationRecord[];
  evidences: EvidenceRecord[];
  claims: ClaimRecord[];
  evaluations: EvaluationRecord[];
  pending: { certifications: number; evidences: number; claims: number; total: number };
  preview: GreenScorePreview;
}

export interface CertificationSubmission {
  certificationId: string;
  certificateNumber: string;
  issuedAt: string;
  expiresAt: string;
  documentUrl?: string;
  document?: File;
}

export interface EvidenceSubmission {
  criterionId: string;
  /** Đúng một trong hai: documentUrl hoặc document */
  documentUrl?: string;
  document?: File;
  description?: string;
  source?: string;
  validFrom: string;
  validTo: string;
}

export interface ClaimSubmission {
  claimType: ClaimType;
  claimTitle: string;
  claimContent: string;
  /** Không bắt buộc; không gửi cùng document. Khi sửa: bỏ trống cả hai → giữ tài liệu cũ */
  evidenceUrl?: string;
  document?: File;
}

export type AlertType = 'PRODUCT_SUSPENDED' | 'REJECTED' | 'NEEDS_INFO' | 'EXPIRED' | 'EXPIRING_SOON';

export interface GreenAlert {
  productId: string;
  productName: string;
  shopName: string;
  type: AlertType;
  itemType: 'PRODUCT' | 'CERTIFICATION' | 'EVIDENCE' | 'CLAIM';
  itemId: string;
  title: string;
  note: string | null;
  date: string | null;
}

// ---- UC-09 / UC-22: kiểm duyệt
export interface ModerationQueueItem {
  id: string;
  name: string;
  status: ProductStatus;
  imageUrl: string | null;
  greenScore: number | null;
  suspendedReason: string | null;
  createdAt: string;
  shop: { id: string; name: string };
  pending: { certifications: number; evidences: number; claims: number };
}

export interface EvaluationSummary {
  id: string;
  version: number;
  score: number | null;
  status: 'PUBLISHED' | 'INCOMPLETE';
  explanation: string;
  evaluatedAt: string;
}

export interface ReviewRound {
  completed: boolean;
  remaining: number;
  productStatus: ProductStatus;
  evaluation: EvaluationSummary | null;
}

export type ReviewDecision = 'APPROVED' | 'REJECTED' | 'NEEDS_INFO';

export interface ManagedProduct {
  id: string;
  name: string;
  price: string;
  stock: number;
  status: ProductStatus;
  greenScore: number | null;
  greenEvaluationStatus: GreenEvaluationStatus | null;
  suspendedReason: string | null;
  createdAt: string;
  category: { id: string; name: string } | null;
  shop: { id: string; name: string; status: ShopStatus; owner: UserRef };
  imageUrl: string | null;
}

export interface ManagedProductParams {
  status?: ProductStatus | '';
  search?: string;
  shopId?: string;
  page?: number;
  limit?: number;
}

export interface ExpirySweepResult {
  checkedAt: string;
  expiredCertifications: number;
  expiredEvidences: number;
  /** Sản phẩm được tính lại vì minh chứng đã duyệt vừa đến ngày bắt đầu hiệu lực */
  activatedProducts: number;
  reevaluatedProducts: number;
}
