import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { setupApp } from '../../src/common/config/app-setup';
import { hashPassword } from '../../src/common/utils/password.util';
import type { ProductStatus } from '../../src/generated/prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';

process.env.NODE_ENV = 'test';

interface Card {
  id: string;
  name: string;
  price: string;
  imageUrl: string | null;
  shop: { id: string; slug: string };
  approvedCertifications: { code: string | null; certificateNumber: string }[];
  greenScore: number | null;
  favoriteCount: number;
  isFavorited: boolean;
}
interface ListBody {
  items: Card[];
  meta: { total: number; page: number; limit: number; totalPages: number };
  facets: {
    categories: { slug: string; productCount: number }[];
    shops: { slug: string; productCount: number }[];
  };
}

const DAY = 86_400_000;

describe('Danh sách sản phẩm, bộ lọc và thả tim (e2e)', () => {
  let app: INestApplication<App>;
  let db: PrismaService;
  /** Token riêng của lượt chạy: tên sản phẩm chứa token → lọc search=token chỉ thấy dữ liệu của suite này. */
  const run = `zq${randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const password = 'GreenShop@2026';
  const userIds: string[] = [];
  const shopIds: string[] = [];
  const categoryIds: string[] = [];
  let certificationId = '';
  const ids: Record<string, string> = {};
  let buyer: string;
  let otherBuyer: string;
  let seller: string;

  function api(method: 'get' | 'post' | 'patch' | 'delete', path: string, token?: string) {
    const call = request(app.getHttpServer())[method](`/api${path}`);
    return token ? call.set('Authorization', `Bearer ${token}`) : call;
  }

  async function list(query: string, token?: string): Promise<ListBody> {
    const res = await api('get', `/products?search=${run}${query ? `&${query}` : ''}`, token).expect(200);
    return res.body.data as ListBody;
  }

  const names = (body: ListBody) => body.items.map((item) => item.name.replace(` ${run}`, ''));

  async function createUser(role: string) {
    const entry = await db.role.upsert({ where: { name: role }, update: {}, create: { name: role } });
    const email = `products.${run}.${userIds.length}@test.greenshopping.vn`;
    const user = await db.user.create({
      data: {
        email,
        fullName: `E2E ${role}`,
        passwordHash: await hashPassword(password),
        roles: { create: { roleId: entry.id } },
      },
    });
    userIds.push(user.id);
    const login = await api('post', '/auth/login').send({ identifier: email, password }).expect(200);
    return { id: user.id, token: login.body.data.access_token as string };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get(PrismaService);

    buyer = (await createUser('CUSTOMER')).token;
    otherBuyer = (await createUser('CUSTOMER')).token;
    const owner = await createUser('SELLER');
    seller = owner.token;

    const parent = await db.category.create({ data: { name: `Cha ${run}`, slug: `${run}-cha` } });
    const child = await db.category.create({
      data: { name: `Con ${run}`, slug: `${run}-con`, parentId: parent.id },
    });
    const other = await db.category.create({ data: { name: `Khác ${run}`, slug: `${run}-khac` } });
    categoryIds.push(child.id, parent.id, other.id);

    const shop = async (key: string, status: 'ACTIVE' | 'SUSPENDED') => {
      const row = await db.shop.create({
        data: { name: `Shop ${key} ${run}`, slug: `${run}-${key}`, status, ownerId: owner.id },
      });
      shopIds.push(row.id);
      return row.id;
    };
    const shopA = await shop('a', 'ACTIVE');
    const shopB = await shop('b', 'ACTIVE');
    const shopClosed = await shop('closed', 'SUSPENDED');

    certificationId = (
      await db.certification.create({
        data: { name: `FSC ${run}`, issuer: 'E2E', standardCode: `FSC-${run}` },
      })
    ).id;
    const now = Date.now();
    const cert = (status: 'APPROVED' | 'PENDING', expiresInDays: number) => ({
      create: {
        certificationId,
        certificateNumber: `E2E-${run}-${status}`,
        issuedAt: new Date(now - 400 * DAY),
        expiresAt: new Date(now + expiresInDays * DAY),
        documentUrl: 'https://example.com/e2e.pdf',
        verificationStatus: status,
      },
    });

    const product = async (
      key: string,
      data: {
        shopId: string;
        categoryId?: string;
        status?: ProductStatus;
        price?: number;
        favoriteCount?: number;
        daysAgo?: number;
        greenScore?: number;
        published?: boolean;
        certifications?: ReturnType<typeof cert>;
      },
    ) => {
      const row = await db.product.create({
        data: {
          name: `${key} ${run}`,
          description: 'E2E',
          shopId: data.shopId,
          categoryId: data.categoryId,
          status: data.status ?? 'ACTIVE',
          // CHECK chk_product_suspended_reason_required: SUSPENDED bắt buộc có lý do (UC-22)
          suspendedReason: data.status === 'SUSPENDED' ? 'E2E: vi phạm mô phỏng' : undefined,
          price: data.price ?? 10_000,
          stock: 10,
          favoriteCount: data.favoriteCount ?? 0,
          createdAt: new Date(now - (data.daysAgo ?? 10) * DAY),
          greenScore: data.greenScore,
          greenEvaluationStatus: data.published === undefined ? undefined : data.published ? 'PUBLISHED' : 'INCOMPLETE',
          images: { create: [{ imageUrl: `/e2e/${key}-1.png`, sortOrder: 1 }, { imageUrl: `/e2e/${key}-0.png`, sortOrder: 0 }] },
          certifications: data.certifications,
        },
      });
      ids[key] = row.id;
    };
    // 4 sản phẩm công khai
    await product('P1', { shopId: shopA, categoryId: parent.id, price: 100_000, favoriteCount: 5, daysAgo: 3, greenScore: 90, published: true, certifications: cert('APPROVED', 365) });
    await product('P2', { shopId: shopA, categoryId: child.id, price: 50_000, favoriteCount: 20, daysAgo: 1, greenScore: 70, published: false });
    await product('P3', { shopId: shopB, categoryId: other.id, price: 300_000, favoriteCount: 1, daysAgo: 2, certifications: cert('PENDING', 365) });
    await product('P4', { shopId: shopB, categoryId: parent.id, price: 75_000, favoriteCount: 0, daysAgo: 4, greenScore: 80, published: true, certifications: cert('APPROVED', -1) });
    // Không được lọt ra trang công khai
    await product('HIDDEN', { shopId: shopA, status: 'HIDDEN', favoriteCount: 999, certifications: cert('APPROVED', 365) });
    await product('PENDING_REVIEW', { shopId: shopA, status: 'PENDING_REVIEW', favoriteCount: 999 });
    await product('SUSPENDED', { shopId: shopA, status: 'SUSPENDED', favoriteCount: 999 });
    await product('DRAFT', { shopId: shopA, status: 'DRAFT', favoriteCount: 999 });
    await product('CLOSED_SHOP', { shopId: shopClosed, favoriteCount: 999 });
  });

  afterAll(async () => {
    try {
      if (!db) return;
      // product_image, product_certification, product_favorite xóa theo (ON DELETE CASCADE)
      await db.product.deleteMany({ where: { shopId: { in: shopIds } } });
      await db.shop.deleteMany({ where: { id: { in: shopIds } } });
      for (const id of categoryIds) await db.category.deleteMany({ where: { id } });
      if (certificationId) await db.certification.deleteMany({ where: { id: certificationId } });
      await db.auditLog.deleteMany({
        where: { OR: [{ entityId: { in: [...userIds, ...shopIds] } }, { actorUserId: { in: userIds } }] },
      });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await app?.close();
    }
  });

  it('Seller gửi hồ sơ của mình, Staff duyệt rồi khách mới xem được shop', async () => {
    const staff = (await createUser('STAFF')).token;
    const admin = (await createUser('ADMIN')).token;
    const otherSeller = (await createUser('SELLER')).token;
    const shop = { name: '  Gian   hàng kiểm thử ', description: 'Sản phẩm gia dụng' };

    await api('post', '/shops').send(shop).expect(401);
    for (const token of [buyer, staff, admin]) {
      await api('post', '/shops', token).send(shop).expect(403);
      await api('get', '/shops/mine', token).expect(403);
    }
    await api('post', '/shops', seller).send({ ...shop, status: 'ACTIVE' }).expect(400);

    const created = await api('post', '/shops', seller).send(shop).expect(201);
    const id = created.body.data.id as string;
    shopIds.push(id);
    expect(created.body.data).toMatchObject({ name: 'Gian hàng kiểm thử', status: 'PENDING' });
    await api('get', `/shops/${id}`).expect(404);
    for (const token of [buyer, staff, admin]) await api('patch', `/shops/${id}`, token).send(shop).expect(403);
    await api('patch', `/shops/${id}`, otherSeller).send(shop).expect(404);
    await api('get', '/shops/pending', seller).expect(403);
    const pending = await api('get', '/shops/pending', staff).expect(200);
    expect(pending.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));

    const beforeEdit = { expectedName: 'Gian hàng kiểm thử', expectedDescription: shop.description };
    const editedName = 'Gian hàng KIỂM THỬ';
    await api('patch', `/shops/${id}`, seller).send({ ...shop, name: editedName }).expect(200);
    await api('patch', `/shops/${id}/review`, staff)
      .send({ ...beforeEdit, status: 'ACTIVE' })
      .expect(409);
    await api('get', `/shops/${id}`).expect(404);

    const afterEdit = { ...beforeEdit, expectedName: editedName };
    await api('patch', `/shops/${id}/review`, seller)
      .send({ ...afterEdit, status: 'ACTIVE' })
      .expect(403);
    await api('patch', `/shops/${id}/review`, staff)
      .send({ ...afterEdit, status: 'REJECTED' })
      .expect(400);
    await api('patch', `/shops/${id}/review`, staff)
      .send({ ...afterEdit, status: 'REJECTED', note: 'Cần thêm giới thiệu' })
      .expect(200);
    const ownShops = await api('get', '/shops/mine', seller).expect(200);
    expect(ownShops.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id, status: 'REJECTED', rejectionReason: 'Cần thêm giới thiệu' }),
    ]));

    const updated = await api('patch', `/shops/${id}`, seller)
      .send({ ...shop, description: 'Sản phẩm gia dụng từ tre' })
      .expect(200);
    expect(updated.body.data.status).toBe('PENDING');
    await api('patch', `/shops/${id}/review`, staff)
      .send({ ...beforeEdit, expectedDescription: 'Sản phẩm gia dụng từ tre', status: 'ACTIVE' })
      .expect(200);

    const detail = await api('get', `/shops/${id}`).expect(200);
    expect(detail.body.data).toMatchObject({ id, status: 'ACTIVE', description: 'Sản phẩm gia dụng từ tre' });
    expect(detail.body.data).not.toHaveProperty('ownerId');
    expect(detail.body.data).not.toHaveProperty('rejectionReason');
  });

  describe('Guest — chỉ sản phẩm ACTIVE của shop ACTIVE', () => {
    it('danh sách cửa hàng công khai chỉ trả cửa hàng đang hoạt động', async () => {
      const { body } = await api('get', '/shops?limit=100').expect(200);
      expect(body.data.meta).toMatchObject({ page: 1, limit: 100 });
      expect(body.data.items).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: shopIds[0], status: 'ACTIVE' }),
        expect.objectContaining({ id: shopIds[1], status: 'ACTIVE' }),
      ]));
      for (const shop of body.data.items) {
        expect(shop.status).toBe('ACTIVE');
        expect(shop).not.toHaveProperty('ownerId');
        expect(shop).not.toHaveProperty('reviewNote');
      }
      expect(body.data.items).not.toContainEqual(expect.objectContaining({ id: shopIds[2] }));
    });

    it('khách tìm cửa hàng theo tên hoặc giới thiệu; không tìm ra cửa hàng chưa hoạt động', async () => {
      const [first, , hidden] = await Promise.all(
        shopIds.slice(0, 3).map((id) => db.shop.findUniqueOrThrow({ where: { id }, select: { name: true } })),
      );
      const search = async (text: string) => {
        const { items, meta } = (await api('get', '/shops').query({ search: text, limit: 100 }).expect(200)).body.data;
        expect(meta.total).toBe(items.length);
        return (items as { id: string }[]).map(({ id }) => id);
      };
      expect(await search(` ${first.name.toUpperCase()} `)).toContain(shopIds[0]);
      expect(await search(first.name)).not.toContain(shopIds[1]);
      expect(await search(hidden.name)).not.toContain(shopIds[2]);
      const { description } = await db.shop.findUniqueOrThrow({ where: { id: shopIds[0] }, select: { description: true } });
      try {
        await db.shop.update({ where: { id: shopIds[0] }, data: { description: `Đồ tre thủ công ${run}` } });
        expect(await search(`tre thu cong ${run}`)).toEqual([shopIds[0]]);
        expect(await search(`${run}%`)).toEqual([]);
      } finally {
        await db.shop.update({ where: { id: shopIds[0] }, data: { description } });
      }
      await api('get', `/shops?search=${'a'.repeat(101)}`).expect(400);
    });

    it('ẩn DRAFT/PENDING_REVIEW/HIDDEN/SUSPENDED và shop không ACTIVE; isFavorited luôn false', async () => {
      const body = await list('');
      expect(names(body).sort()).toEqual(['P1', 'P2', 'P3', 'P4']);
      expect(body.meta).toEqual({ total: 4, page: 1, limit: 12, totalPages: 1 });
      expect(body.items.every((item) => item.isFavorited === false)).toBe(true);
    });

    it('mặc định "mới nhất"; ảnh chính là sort_order nhỏ nhất', async () => {
      const body = await list('');
      expect(names(body)).toEqual(['P2', 'P3', 'P1', 'P4']);
      expect(body.items.find((item) => item.id === ids.P1)?.imageUrl).toBe('/e2e/P1-0.png');
    });

    it('chỉ hiển thị chứng nhận APPROVED còn hạn; Green Score chỉ khi PUBLISHED và có chứng nhận hợp lệ', async () => {
      const byId = new Map((await list('')).items.map((item) => [item.id, item]));
      expect(byId.get(ids.P1)?.approvedCertifications).toEqual([
        expect.objectContaining({ code: `FSC-${run}`, certificateNumber: `E2E-${run}-APPROVED` }),
      ]);
      expect(byId.get(ids.P1)?.greenScore).toBe(90);
      expect(byId.get(ids.P2)?.greenScore).toBeNull(); // INCOMPLETE
      expect(byId.get(ids.P3)?.approvedCertifications).toEqual([]); // PENDING
      expect(byId.get(ids.P4)?.approvedCertifications).toEqual([]); // APPROVED nhưng đã hết hạn
      expect(byId.get(ids.P4)?.greenScore).toBeNull();
    });

    it('hasGreenCert=true chỉ giữ sản phẩm có chứng nhận APPROVED còn hạn', async () => {
      expect(names(await list('hasGreenCert=true'))).toEqual(['P1']);
      expect(names(await list('hasGreenCert=false')).sort()).toEqual(['P1', 'P2', 'P3', 'P4']);
    });

    it('lọc danh mục cha gồm danh mục con; lọc theo id hoặc slug của danh mục / shop', async () => {
      expect(names(await list(`categorySlug=${run}-cha`)).sort()).toEqual(['P1', 'P2', 'P4']);
      expect(names(await list(`categoryId=${categoryIds[0]}`))).toEqual(['P2']);
      expect(names(await list(`shopSlug=${run}-a`)).sort()).toEqual(['P1', 'P2']);
      expect(names(await list(`shopId=${shopIds[1]}`)).sort()).toEqual(['P3', 'P4']);
    });

    it('chọn nhiều danh mục / cửa hàng (slug ngăn cách dấu phẩy) → OR trong bộ lọc, AND giữa các bộ lọc', async () => {
      expect(names(await list(`categorySlug=${run}-con,${run}-khac`)).sort()).toEqual(['P2', 'P3']);
      expect(names(await list(`shopSlug=${run}-a,${run}-b`)).sort()).toEqual(['P1', 'P2', 'P3', 'P4']);
      expect(names(await list(`categorySlug=${run}-cha,${run}-khac&shopSlug=${run}-b`)).sort()).toEqual(['P3', 'P4']);
    });

    it('search khớp tên shop, không phân biệt hoa thường; ký tự % không phải wildcard', async () => {
      const res = await api('get', `/products?search=${encodeURIComponent(`SHOP B ${run.toUpperCase()}`)}`).expect(200);
      expect((res.body.data as ListBody).items.map((item) => item.id).sort()).toEqual([ids.P3, ids.P4].sort());
      const wildcard = await api('get', `/products?search=${encodeURIComponent(`${run}%`)}`).expect(200);
      expect((wildcard.body.data as ListBody).meta.total).toBe(0);
    });

    it.each([
      ['price_asc', ['P2', 'P4', 'P1', 'P3']],
      ['price_desc', ['P3', 'P1', 'P4', 'P2']],
      ['favorite_desc', ['P2', 'P1', 'P3', 'P4']],
      ['newest', ['P2', 'P3', 'P1', 'P4']],
    ])('sortBy=%s', async (sortBy, expected) => {
      expect(names(await list(`sortBy=${sortBy}`))).toEqual(expected);
    });

    it('phân trang: limit=3&page=2 → 1 sản phẩm còn lại, meta đúng', async () => {
      const body = await list('limit=3&page=2&sortBy=price_asc');
      expect(names(body)).toEqual(['P3']);
      expect(body.meta).toEqual({ total: 4, page: 2, limit: 3, totalPages: 2 });
    });

    it('facet đếm theo bộ lọc hiện tại; danh mục cha cộng danh mục con; shop không ACTIVE không có trong facet', async () => {
      const { facets } = await list('');
      const category = new Map(facets.categories.map((item) => [item.slug, item.productCount]));
      expect(category.get(`${run}-cha`)).toBe(3);
      expect(category.get(`${run}-con`)).toBe(1);
      expect(category.get(`${run}-khac`)).toBe(1);
      const shop = new Map(facets.shops.map((item) => [item.slug, item.productCount]));
      expect(shop.get(`${run}-a`)).toBe(2);
      expect(shop.get(`${run}-b`)).toBe(2);
      expect(shop.has(`${run}-closed`)).toBe(false);
    });

    it.each([
      ['sortBy=popular'],
      ['page=0'],
      ['limit=100'],
      ['hasGreenCert=yes'],
      ['categoryId=khong-phai-uuid'],
      ['categorySlug=Sai%20Slug'],
      ['shopSlug=a,,b'],
      ['categorySlug='],
      ['foo=1'],
    ])('tham số lọc không hợp lệ (%s) → 400', async (query) => {
      const res = await api('get', `/products?${query}`).expect(400);
      expect(res.body.success).toBe(false);
    });

    it('token hỏng trên route công khai → vẫn 200 như Guest (không đẩy về /login)', async () => {
      const body = (await api('get', `/products?search=${run}`, 'token.hong.roi').expect(200)).body
        .data as ListBody;
      expect(body.meta.total).toBe(4);
    });

    it('chi tiết: sản phẩm ẩn hoặc shop ngừng hoạt động → 404; sản phẩm công khai có đủ ảnh theo thứ tự', async () => {
      await api('get', `/products/${ids.HIDDEN}`).expect(404);
      await api('get', `/products/${ids.CLOSED_SHOP}`).expect(404);
      const detail = await api('get', `/products/${ids.P1}`).expect(200);
      expect(detail.body.data.images.map((image: { imageUrl: string }) => image.imageUrl)).toEqual([
        '/e2e/P1-0.png',
        '/e2e/P1-1.png',
      ]);
      expect(detail.body.data.isFavorited).toBe(false);
    });
  });

  describe('Thả tim / bỏ tim', () => {
    it('Guest → 401; Seller (không phải Customer) → 403', async () => {
      await api('post', `/products/${ids.P1}/favorite`).expect(401);
      await api('post', `/products/${ids.P1}/favorite`, seller).expect(403);
    });

    it('Customer thả tim → +1, isFavorited giữ nguyên khi tải lại (F5); bỏ tim → -1', async () => {
      const liked = await api('post', `/products/${ids.P1}/favorite`, buyer).expect(200);
      expect(liked.body.data).toEqual({ productId: ids.P1, isFavorited: true, favoriteCount: 6 });

      const reload = await list('', buyer);
      const p1 = reload.items.find((item) => item.id === ids.P1);
      expect(p1).toMatchObject({ isFavorited: true, favoriteCount: 6 });
      expect((await api('get', `/products/${ids.P1}`, buyer).expect(200)).body.data.isFavorited).toBe(true);
      // Trạng thái tim là theo từng người dùng
      expect((await list('', otherBuyer)).items.find((item) => item.id === ids.P1)?.isFavorited).toBe(false);

      const unliked = await api('post', `/products/${ids.P1}/favorite`, buyer).expect(200);
      expect(unliked.body.data).toEqual({ productId: ids.P1, isFavorited: false, favoriteCount: 5 });
      expect(await db.productFavorite.count({ where: { productId: ids.P1 } })).toBe(0);
    });

    it('bấm đúp đồng thời → xử lý tuần tự, không lỗi, kết quả khớp số lần bấm (2 lần = về như cũ)', async () => {
      const [first, second] = await Promise.all([
        api('post', `/products/${ids.P2}/favorite`, buyer),
        api('post', `/products/${ids.P2}/favorite`, buyer),
      ]);
      expect([first.status, second.status]).toEqual([200, 200]);
      // Một lần thả tim, một lần bỏ tim (thứ tự hoàn tất của 2 request không cố định)
      expect([first.body.data.isFavorited, second.body.data.isFavorited]).toEqual(
        expect.arrayContaining([true, false]),
      );
      const row = await db.product.findUniqueOrThrow({ where: { id: ids.P2 } });
      expect(row.favoriteCount).toBe(20);
      expect(await db.productFavorite.count({ where: { productId: ids.P2 } })).toBe(0);
    });

    it('bỏ tim không bao giờ làm favoriteCount âm', async () => {
      const buyerId = userIds[0];
      await db.productFavorite.create({ data: { userId: buyerId, productId: ids.P4 } }); // favoriteCount = 0
      const res = await api('post', `/products/${ids.P4}/favorite`, buyer).expect(200);
      expect(res.body.data).toEqual({ productId: ids.P4, isFavorited: false, favoriteCount: 0 });
    });

    it.each([['HIDDEN'], ['PENDING_REVIEW'], ['SUSPENDED'], ['DRAFT'], ['CLOSED_SHOP']])(
      'sản phẩm %s → 404, không ghi bản ghi yêu thích',
      async (key) => {
        await api('post', `/products/${ids[key]}/favorite`, buyer).expect(404);
        expect(await db.productFavorite.count({ where: { productId: ids[key] } })).toBe(0);
      },
    );

    it('id không tồn tại → 404; id sai định dạng → 400', async () => {
      await api('post', `/products/${randomUUID()}/favorite`, buyer).expect(404);
      await api('post', '/products/khong-phai-uuid/favorite', buyer).expect(400);
    });
  });

  describe('Tài liệu chứng nhận hiện hành', () => {
    const objects = [
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>\nendobj\n',
    ];
    let content = '%PDF-1.4\n';
    const offsets = objects.map((object) => {
      const offset = content.length;
      content += object;
      return `${String(offset).padStart(10, '0')} 00000 n \n`;
    });
    const pdf = Buffer.from(
      `${content}xref\n0 4\n0000000000 65535 f \n${offsets.join('')}` +
        `trailer\n<< /Root 1 0 R /Size 4 >>\nstartxref\n${content.length}\n%%EOF\n`,
    );
    const documentUrl = 'https://example.com/certificate.pdf';

    function submit(productId: string, token: string, certificateNumber = 'E2E-CERT-NEW') {
      return api('post', `/seller/products/${productId}/certifications`, token).field({
        certificationId,
        certificateNumber,
        issuedAt: new Date(Date.now() - DAY).toISOString().slice(0, 10),
        expiresAt: new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10),
      });
    }

    it('chặn dữ liệu thiếu, hai nguồn cùng lúc, sai định dạng, quá 5 MiB và nộp chéo shop', async () => {
      const outsider = (await createUser('SELLER')).token;
      await submit(ids.P2, buyer).field('documentUrl', documentUrl).expect(403);
      await submit(ids.P2, outsider).field('documentUrl', documentUrl).expect(403);
      await submit(ids.P2, seller).expect(400);
      await submit(ids.P2, seller)
        .field('documentUrl', documentUrl)
        .attach('document', pdf, 'evidence.pdf')
        .expect(400);
      await submit(ids.P2, seller)
        .attach('document', pdf, 'evidence.pdf')
        .attach('document', pdf, 'second.pdf')
        .expect(400);
      await submit(ids.P2, seller).field('documentUrl', 'file:///certificate.pdf').expect(400);
      await submit(ids.P2, seller)
        .attach('document', Buffer.from('not a PDF'), 'invalid.pdf')
        .expect(400);
      await submit(ids.P2, seller)
        .attach('document', Buffer.alloc(5 * 1024 * 1024 + 1), 'large.pdf')
        .expect(413);
      expect(await db.productCertification.count({ where: { productId: ids.P2 } })).toBe(0);
    });

    it('cho tải PDF riêng tư, duyệt đúng bản và thay thế bằng URL trong cùng loại chứng nhận', async () => {
      const staff = (await createUser('STAFF')).token;
      const outsider = (await createUser('SELLER')).token;
      const productPath = `/products/${ids.P1}`;
      const before = await api('get', productPath).expect(200);
      const originalId = before.body.data.approvedCertifications[0].id as string;
      const uploaded = await submit(ids.P1, seller).attach('document', pdf, 'evidence.pdf').expect(201);
      const record = uploaded.body.data;
      expect(record).toMatchObject({
        productId: ids.P1, certificationId, documentType: 'PDF', documentUrl: null,
        verificationStatus: 'PENDING', versionNo: 2,
      });
      expect(record).not.toHaveProperty('documentPdf');
      expect((await api('get', productPath).expect(200)).body.data.approvedCertifications).toEqual([]);

      const pdfPath = `/certifications/${record.id as string}/document`;
      await api('get', pdfPath).expect(401);
      await api('get', pdfPath, buyer).expect(403);
      await api('get', pdfPath, outsider).expect(404);
      for (const token of [seller, staff]) {
        const file = await api('get', pdfPath, token)
          .buffer(true)
          .parse((response, done) => {
            const chunks: Buffer[] = [];
            response.on('data', (chunk: Buffer) => chunks.push(chunk));
            response.on('end', () => done(null, Buffer.concat(chunks)));
          })
          .expect('Content-Type', /application\/pdf/)
          .expect('Content-Disposition', /attachment/)
          .expect(200);
        expect(file.body).toEqual(pdf);
      }
      const dossierPath = `/green-moderation/products/${ids.P1}`;
      const dossier = await api('get', dossierPath, staff).expect(200);
      expect(dossier.body.data.certifications).toContainEqual(expect.objectContaining({ id: record.id, documentType: 'PDF' }));
      const approve = () => api('patch', `/green-moderation/certifications/${record.id as string}`, staff)
        .send({ decision: 'APPROVED' });
      await approve().expect(200);
      const published = (await api('get', productPath).expect(200)).body.data.approvedCertifications;
      expect(published).toEqual([expect.objectContaining({ id: record.id })]);
      expect(published[0]).not.toHaveProperty('documentUrl');
      await api('get', pdfPath).expect(401);

      const replacement = await submit(ids.P1, seller).field('documentUrl', documentUrl).expect(201);
      expect(replacement.body.data).toMatchObject({ documentType: 'URL', documentUrl, versionNo: 3 });
      await approve().expect(409);
      await api('get', pdfPath, seller).expect(200);
      const versions = await db.productCertification.findMany({
        where: { productId: ids.P1, certificationId }, orderBy: { versionNo: 'asc' },
        select: { id: true, currentVersion: true, documentUrl: true },
      });
      expect(versions).toEqual([
        { id: originalId, currentVersion: null, documentUrl: 'https://example.com/e2e.pdf' },
        { id: record.id, currentVersion: null, documentUrl: null },
        { id: replacement.body.data.id, currentVersion: true, documentUrl },
      ]);
      await api('delete', `/seller/products/${ids.P1}/certifications/${replacement.body.data.id}`, seller).expect(200);
      const restored = (await api('get', productPath).expect(200)).body.data.approvedCertifications;
      expect(restored).toEqual([expect.objectContaining({ id: record.id })]);
    });

    it('hai yêu cầu cùng loại chạy song song vẫn chỉ có một bản hiện hành', async () => {
      const requests = ['CERT-A', 'CERT-B'].map((number) =>
        submit(ids.P2, seller, number).field('documentUrl', documentUrl),
      );
      const responses = await Promise.all(requests);
      expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
      const versions = await db.productCertification.findMany({
        where: { productId: ids.P2, certificationId }, orderBy: { versionNo: 'asc' },
        select: { versionNo: true, currentVersion: true },
      });
      expect(versions).toEqual([{ versionNo: 1, currentVersion: true }]);
    });
  });
});
