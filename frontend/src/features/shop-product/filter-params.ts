import type { FilterParams, ProductSort } from './types';

/**
 * Đồng bộ bộ lọc Storefront với URL (/products?q=&category=&shop=&cert=1&sort=&page=).
 * URL dùng slug cho dễ đọc/chia sẻ; giá trị lạ trên URL bị bỏ qua thay vì gửi lên API (tránh 400).
 * `q` giữ nguyên tên tham số của ô tìm kiếm trên Header.
 */
export const PAGE_SIZE = 12;
const MAX_SEARCH_LENGTH = 100;
const MAX_PAGE = 10_000;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const SORT_OPTIONS: readonly { value: ProductSort; label: string }[] = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'favorite_desc', label: 'Được yêu thích nhất' },
  { value: 'price_asc', label: 'Giá: Thấp đến Cao' },
  { value: 'price_desc', label: 'Giá: Cao đến Thấp' },
];

export interface CatalogFilters {
  q: string;
  category: string | null;
  shop: string | null;
  /** Chỉ sản phẩm có chứng nhận xanh đã duyệt, còn hạn */
  cert: boolean;
  sort: ProductSort;
  page: number;
}

export const DEFAULT_FILTERS: CatalogFilters = {
  q: '',
  category: null,
  shop: null,
  cert: false,
  sort: 'newest',
  page: 1,
};

interface ReadableParams {
  get(name: string): string | null;
}

const slugOrNull = (value: string | null) => (value && SLUG_REGEX.test(value) ? value : null);
const isSort = (value: string | null): value is ProductSort =>
  SORT_OPTIONS.some((option) => option.value === value);

export function parseCatalogFilters(params: ReadableParams): CatalogFilters {
  const page = Number(params.get('page'));
  const sort = params.get('sort');
  const cert = params.get('cert');
  return {
    q: (params.get('q') ?? '').trim().slice(0, MAX_SEARCH_LENGTH),
    category: slugOrNull(params.get('category')),
    shop: slugOrNull(params.get('shop')),
    cert: cert === '1' || cert === 'true',
    sort: isSort(sort) ? sort : DEFAULT_FILTERS.sort,
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
  };
}

/** Chuỗi query cho URL Storefront; bỏ giá trị mặc định để URL gọn. */
export function catalogQueryString(filters: CatalogFilters): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.shop) params.set('shop', filters.shop);
  if (filters.cert) params.set('cert', '1');
  if (filters.sort !== DEFAULT_FILTERS.sort) params.set('sort', filters.sort);
  if (filters.page > 1) params.set('page', String(filters.page));
  return params.toString();
}

export function toFilterParams(filters: CatalogFilters): FilterParams {
  return {
    search: filters.q || undefined,
    categorySlug: filters.category ?? undefined,
    shopSlug: filters.shop ?? undefined,
    hasGreenCert: filters.cert || undefined,
    sortBy: filters.sort,
    page: filters.page,
    limit: PAGE_SIZE,
  };
}

/** Chuỗi query gửi API: chỉ các khóa có giá trị (backend từ chối tham số lạ/rỗng). */
export function toApiQuery(params: FilterParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** Số bộ lọc đang bật (không tính từ khóa và cách sắp xếp) — hiển thị trên nút "Bộ lọc (n)". */
export function activeFilterCount(filters: CatalogFilters): number {
  return [filters.category, filters.shop, filters.cert || null].filter(Boolean).length;
}
