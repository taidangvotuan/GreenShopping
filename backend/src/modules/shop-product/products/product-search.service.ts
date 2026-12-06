import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { DEFAULT_PAGE_SIZE, type ProductFilterDto, type ProductSort } from './dto/product-filter.dto';
import {
  PUBLIC_PRODUCT_WHERE,
  productCardSelect,
  toPublicProductCard,
  validCertificationWhere,
  type PublicProductCard,
} from './public-product';

export interface PageMeta {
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
  /** Số sản phẩm khớp các bộ lọc KHÁC danh mục; danh mục cha cộng cả danh mục con. */
  productCount: number;
}

export interface ShopFacet {
  id: string;
  name: string;
  slug: string;
  /** Số sản phẩm khớp các bộ lọc KHÁC cửa hàng. */
  productCount: number;
}

export interface ProductListResult {
  items: PublicProductCard[];
  meta: PageMeta;
  facets: { categories: CategoryFacet[]; shops: ShopFacet[] };
}

type ProductFilter = Pick<
  ProductFilterDto,
  'search' | 'categoryId' | 'categorySlug' | 'shopId' | 'shopSlug' | 'hasGreenCert'
>;

/**
 * Prisma KHÔNG escape ký tự đại diện của LIKE trong `contains` (MySQL) → "50%" sẽ khớp mọi thứ bắt đầu bằng "50".
 * Escape `\`, `%`, `_` bằng ký tự escape mặc định của MySQL để từ khóa luôn được so khớp theo nghĩa đen.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** WHERE cho danh sách công khai: điều kiện ACTIVE luôn có mặt, các bộ lọc khác kết hợp AND. */
export function buildProductWhere(filter: ProductFilter, now: Date): Prisma.ProductWhereInput {
  const and: Prisma.ProductWhereInput[] = [PUBLIC_PRODUCT_WHERE];
  const search = filter.search?.trim();
  if (search) {
    // Cột utf8mb4_unicode_ci → LIKE không phân biệt hoa/thường ("BÌNH" khớp "Bình")
    const term = escapeLike(search);
    and.push({ OR: [{ name: { contains: term } }, { shop: { name: { contains: term } } }] });
  }
  if (filter.categoryId) {
    and.push({
      category: { status: 'ACTIVE', OR: [{ id: filter.categoryId }, { parentId: filter.categoryId }] },
    });
  }
  if (filter.categorySlug?.length) {
    // Chọn nhiều danh mục → OR; mỗi danh mục gồm cả danh mục con
    const slugs = filter.categorySlug;
    and.push({
      category: {
        status: 'ACTIVE',
        OR: [{ slug: { in: slugs } }, { parent: { slug: { in: slugs } } }],
      },
    });
  }
  if (filter.shopId) and.push({ shopId: filter.shopId });
  if (filter.shopSlug?.length) and.push({ shop: { slug: { in: filter.shopSlug } } });
  if (filter.hasGreenCert) and.push({ certifications: { some: validCertificationWhere(now) } });
  return { AND: and };
}

/** Luôn có khóa phụ `id` để thứ tự ổn định giữa các trang khi giá trị sắp xếp trùng nhau. */
export function productOrderBy(sort: ProductSort = 'newest'): Prisma.ProductOrderByWithRelationInput[] {
  switch (sort) {
    case 'favorite_desc':
      return [{ favoriteCount: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }];
    case 'price_asc':
      return [{ price: 'asc' }, { id: 'asc' }];
    case 'price_desc':
      return [{ price: 'desc' }, { id: 'asc' }];
    case 'newest':
      return [{ createdAt: 'desc' }, { id: 'asc' }];
  }
}

@Injectable()
export class ProductSearchService {
  constructor(private readonly db: PrismaService) {}

  async search(filter: ProductFilterDto, viewerId?: string, now = new Date()): Promise<ProductListResult> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? DEFAULT_PAGE_SIZE;
    const where = buildProductWhere(filter, now);

    // count + trang dữ liệu trong cùng transaction → tổng số khớp với danh sách trả về
    const [total, rows] = await this.db.$transaction([
      this.db.product.count({ where }),
      this.db.product.findMany({
        where,
        select: productCardSelect(now),
        orderBy: productOrderBy(filter.sortBy),
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    const [favorited, facets] = await Promise.all([
      this.favoritedIds(
        viewerId,
        rows.map((row) => row.id),
      ),
      this.facets(filter, now),
    ]);

    return {
      items: rows.map((row) => toPublicProductCard(row, favorited.has(row.id))),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      facets,
    };
  }

  /** Guest → tập rỗng (isFavorited luôn false); Customer → chỉ truy vấn trong các sản phẩm của trang hiện tại. */
  private async favoritedIds(viewerId: string | undefined, productIds: string[]): Promise<Set<string>> {
    if (!viewerId || productIds.length === 0) return new Set();
    const rows = await this.db.productFavorite.findMany({
      where: { userId: viewerId, productId: { in: productIds } },
      select: { productId: true },
    });
    return new Set(rows.map((row) => row.productId));
  }

  /** Facet động cho bộ lọc FE: đếm theo các bộ lọc còn lại, kể cả mục đang có 0 sản phẩm. */
  private async facets(filter: ProductFilter, now: Date): Promise<ProductListResult['facets']> {
    const [categories, shops, byCategory, byShop] = await Promise.all([
      this.db.category.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true, name: true, slug: true, parentId: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      this.db.shop.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true, name: true, slug: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      this.db.product.groupBy({
        by: ['categoryId'],
        where: buildProductWhere({ ...filter, categoryId: undefined, categorySlug: undefined }, now),
        _count: { _all: true },
      }),
      this.db.product.groupBy({
        by: ['shopId'],
        where: buildProductWhere({ ...filter, shopId: undefined, shopSlug: undefined }, now),
        _count: { _all: true },
      }),
    ]);

    const own = new Map(byCategory.map((row) => [row.categoryId, row._count._all]));
    const childCount = new Map<string, number>();
    for (const category of categories) {
      if (!category.parentId) continue;
      childCount.set(category.parentId, (childCount.get(category.parentId) ?? 0) + (own.get(category.id) ?? 0));
    }
    const perShop = new Map(byShop.map((row) => [row.shopId, row._count._all]));

    return {
      categories: categories.map((category) => ({
        ...category,
        productCount: (own.get(category.id) ?? 0) + (childCount.get(category.id) ?? 0),
      })),
      shops: shops.map((shop) => ({ ...shop, productCount: perShop.get(shop.id) ?? 0 })),
    };
  }
}
