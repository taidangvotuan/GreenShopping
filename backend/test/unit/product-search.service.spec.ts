import { Prisma } from '../../src/generated/prisma/client';
import {
  buildProductWhere,
  escapeLike,
  productOrderBy,
  ProductSearchService,
} from '../../src/modules/shop-product/products/product-search.service';
import {
  publicGreenScore,
  toPublicProductCard,
} from '../../src/modules/shop-product/products/public-product';
import type { PrismaService } from '../../src/prisma/prisma.service';

const NOW = new Date('2026-11-28T03:00:00.000Z');
const ACTIVE_ONLY = { status: 'ACTIVE', shop: { status: 'ACTIVE' } };

describe('buildProductWhere (UC-04: chỉ ACTIVE + bộ lọc AND)', () => {
  it('không có bộ lọc vẫn ép Product.status = ACTIVE và Shop.status = ACTIVE', () => {
    expect(buildProductWhere({}, NOW)).toEqual({ AND: [ACTIVE_ONLY] });
  });

  it('search tìm theo tên sản phẩm HOẶC tên shop, bỏ khoảng trắng thừa, bỏ qua chuỗi rỗng', () => {
    expect(buildProductWhere({ search: '  bình  ' }, NOW)).toEqual({
      AND: [
        ACTIVE_ONLY,
        { OR: [{ name: { contains: 'bình' } }, { shop: { name: { contains: 'bình' } } }] },
      ],
    });
    expect(buildProductWhere({ search: '   ' }, NOW)).toEqual({ AND: [ACTIVE_ONLY] });
  });

  it('escape ký tự đại diện LIKE (%, _, \\) để từ khóa được so khớp theo nghĩa đen', () => {
    expect(escapeLike('giảm 50%_a\\b')).toBe('giảm 50\\%\\_a\\\\b');
    expect(buildProductWhere({ search: '100%' }, NOW).AND).toContainEqual({
      OR: [{ name: { contains: '100\\%' } }, { shop: { name: { contains: '100\\%' } } }],
    });
  });

  it('lọc danh mục gồm cả danh mục con và chỉ danh mục ACTIVE', () => {
    const where = buildProductWhere({ categorySlug: ['nha-bep-xanh'] }, NOW);
    expect(where.AND).toContainEqual({
      category: {
        status: 'ACTIVE',
        OR: [{ slug: { in: ['nha-bep-xanh'] } }, { parent: { slug: { in: ['nha-bep-xanh'] } } }],
      },
    });
  });

  it('chọn nhiều danh mục / cửa hàng → OR trong cùng bộ lọc, AND giữa các bộ lọc', () => {
    const where = buildProductWhere({ categorySlug: ['a', 'b'], shopSlug: ['shop-x', 'shop-y'] }, NOW);
    expect(where.AND).toEqual([
      ACTIVE_ONLY,
      { category: { status: 'ACTIVE', OR: [{ slug: { in: ['a', 'b'] } }, { parent: { slug: { in: ['a', 'b'] } } }] } },
      { shop: { slug: { in: ['shop-x', 'shop-y'] } } },
    ]);
  });

  it('danh sách slug rỗng nghĩa là không lọc', () => {
    expect(buildProductWhere({ categorySlug: [], shopSlug: [] }, NOW)).toEqual({ AND: [ACTIVE_ONLY] });
  });

  it('hasGreenCert chỉ nhận chứng nhận hiện hành, APPROVED và còn hạn', () => {
    const where = buildProductWhere({ hasGreenCert: true, shopId: 'shop-1' }, NOW);
    expect(where.AND).toEqual([
      ACTIVE_ONLY,
      { shopId: 'shop-1' },
      { certifications: { some: { currentVersion: true, verificationStatus: 'APPROVED', expiresAt: { gt: NOW } } } },
    ]);
  });

  it('hasGreenCert=false nghĩa là không lọc (không phải "chỉ sản phẩm chưa chứng nhận")', () => {
    expect(buildProductWhere({ hasGreenCert: false }, NOW)).toEqual({ AND: [ACTIVE_ONLY] });
  });
});

describe('productOrderBy', () => {
  it.each([
    [undefined, [{ createdAt: 'desc' }, { id: 'asc' }]],
    ['newest', [{ createdAt: 'desc' }, { id: 'asc' }]],
    ['favorite_desc', [{ favoriteCount: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }]],
    ['price_asc', [{ price: 'asc' }, { id: 'asc' }]],
    ['price_desc', [{ price: 'desc' }, { id: 'asc' }]],
  ] as const)('%s → luôn có khóa phụ id để phân trang ổn định', (sort, expected) => {
    expect(productOrderBy(sort)).toEqual(expected);
  });
});

describe('publicGreenScore (chống greenwashing)', () => {
  const score = new Prisma.Decimal('92.50');

  it('công bố khi PUBLISHED và còn chứng nhận hợp lệ', () => {
    expect(publicGreenScore(score, 'PUBLISHED', 1)).toBe(92.5);
  });

  it.each([
    ['chưa công bố (INCOMPLETE)', score, 'INCOMPLETE', 1],
    ['phiên bản cũ (SUPERSEDED)', score, 'SUPERSEDED', 2],
    ['không còn chứng nhận hợp lệ', score, 'PUBLISHED', 0],
    ['chưa có điểm', null, 'PUBLISHED', 1],
  ] as const)('ẩn điểm (null, không suy ra 0) khi %s', (_label, value, status, valid) => {
    expect(publicGreenScore(value, status, valid)).toBeNull();
  });
});

describe('toPublicProductCard', () => {
  it('map chứng nhận hợp lệ, ảnh chính, giá dạng chuỗi và isFavorited', () => {
    const card = toPublicProductCard(
      {
        id: 'p-1',
        name: 'Bình giữ nhiệt',
        price: new Prisma.Decimal(289000),
        stock: 5,
        greenScore: new Prisma.Decimal(86),
        greenEvaluationStatus: 'PUBLISHED',
        favoriteCount: 7,
        createdAt: NOW,
        shop: { id: 's-1', name: 'Mộc Living', slug: 'moc-living' },
        category: null,
        images: [{ imageUrl: '/shopping/bottle.png' }],
        certifications: [
          {
            id: 'pc-1',
            certificateNumber: 'DEMO-FSC-0001',
            expiresAt: new Date('2028-02-29T00:00:00.000Z'),
            certification: { id: 'c-1', name: 'FSC', issuer: 'FSC', standardCode: 'FSC' },
          },
        ],
      },
      true,
    );
    expect(card).toMatchObject({
      price: '289000',
      imageUrl: '/shopping/bottle.png',
      greenScore: 86,
      isFavorited: true,
      approvedCertifications: [{ code: 'FSC', certificateNumber: 'DEMO-FSC-0001', expiresAt: '2028-02-29' }],
    });
  });
});

describe('ProductSearchService.search', () => {
  function setup(favorites: { productId: string }[] = []) {
    const rows = [
      {
        id: 'p-1',
        name: 'A',
        price: new Prisma.Decimal(100),
        stock: 1,
        greenScore: null,
        greenEvaluationStatus: null,
        favoriteCount: 3,
        createdAt: NOW,
        shop: { id: 's-1', name: 'Shop', slug: 'shop' },
        category: { id: 'c-child', name: 'Con', slug: 'con' },
        images: [],
        certifications: [],
      },
    ];
    const db = {
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
      product: {
        count: jest.fn().mockResolvedValue(13),
        findMany: jest.fn().mockResolvedValue(rows),
        groupBy: jest
          .fn()
          .mockResolvedValueOnce([
            { categoryId: 'c-parent', _count: { _all: 2 } },
            { categoryId: 'c-child', _count: { _all: 5 } },
          ])
          .mockResolvedValueOnce([{ shopId: 's-1', _count: { _all: 7 } }]),
      },
      productFavorite: { findMany: jest.fn().mockResolvedValue(favorites) },
      category: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'c-parent', name: 'Cha', slug: 'cha', parentId: null },
          { id: 'c-child', name: 'Con', slug: 'con', parentId: 'c-parent' },
        ]),
      },
      shop: {
        findMany: jest.fn().mockResolvedValue([
          { id: 's-1', name: 'Shop', slug: 'shop' },
          { id: 's-2', name: 'Shop trống', slug: 'shop-trong' },
        ]),
      },
    };
    return { db, service: new ProductSearchService(db as unknown as PrismaService) };
  }

  it('Guest: không truy vấn bảng yêu thích, isFavorited = false, meta phân trang đúng', async () => {
    const { db, service } = setup();
    const result = await service.search({ page: 2, limit: 12 }, undefined, NOW);

    expect(db.productFavorite.findMany).not.toHaveBeenCalled();
    expect(result.items[0].isFavorited).toBe(false);
    expect(result.meta).toEqual({ total: 13, page: 2, limit: 12, totalPages: 2 });
    expect(db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 12, take: 12 }));
  });

  it('Customer: isFavorited theo bảng product_favorite, chỉ hỏi trong các sản phẩm của trang', async () => {
    const { db, service } = setup([{ productId: 'p-1' }]);
    const result = await service.search({}, 'user-1', NOW);

    expect(db.productFavorite.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', productId: { in: ['p-1'] } },
      select: { productId: true },
    });
    expect(result.items[0].isFavorited).toBe(true);
  });

  it('facet: danh mục cha cộng cả danh mục con, mục không có sản phẩm vẫn trả về với 0', async () => {
    const { service } = setup();
    const { facets } = await service.search({}, undefined, NOW);

    expect(facets.categories).toEqual([
      { id: 'c-parent', name: 'Cha', slug: 'cha', parentId: null, productCount: 7 },
      { id: 'c-child', name: 'Con', slug: 'con', parentId: 'c-parent', productCount: 5 },
    ]);
    expect(facets.shops).toEqual([
      { id: 's-1', name: 'Shop', slug: 'shop', productCount: 7 },
      { id: 's-2', name: 'Shop trống', slug: 'shop-trong', productCount: 0 },
    ]);
  });
});
