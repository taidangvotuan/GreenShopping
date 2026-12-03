/** Khớp enum Prisma ở backend/prisma/schema/shop-product.prisma */
export type ProductStatus = 'DRAFT' | 'PENDING_REVIEW' | 'ACTIVE' | 'HIDDEN' | 'SUSPENDED';
export type ShopStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED';

export interface Shop {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  brandColor: string | null;
  verifiedAt: string | null;
  createdAt: string;
  status: ShopStatus;
  rejectionReason?: string | null;
}

export interface ShopFields {
  name: string;
  description?: string;
}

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

export interface CertificationType {
  id: string;
  name: string;
  issuer: string;
}

export type CertificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export interface CertificationRecord {
  id: string;
  productId: string;
  productName: string;
  shopName: string;
  certificationId: string;
  name: string;
  issuer: string;
  certificateNumber: string;
  issuedAt: string;
  expiresAt: string;
  documentType: 'PDF' | 'URL';
  documentUrl: string | null;
  verificationStatus: CertificationStatus;
  reviewNote: string | null;
  versionNo: number;
  submittedAt: string;
  verifiedAt: string | null;
}

export interface SellerCertificationData {
  products: { id: string; name: string; shopName: string }[];
  types: CertificationType[];
  certificates: CertificationRecord[];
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

/** GET /products/:id */
export interface ProductDetail extends Product {
  description: string;
  images: ProductImage[];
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
