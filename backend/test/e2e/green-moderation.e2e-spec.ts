import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { setupApp } from '../../src/common/config/app-setup';
import { hashPassword } from '../../src/common/utils/password.util';
import { PrismaService } from '../../src/prisma/prisma.service';
import { captureCodes, registerVerified } from '../register-verified';

process.env.NODE_ENV = 'test';

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
const DAY = 86_400_000;
const dateOnly = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);
/** Ngày theo lịch Việt Nam (ngày bắt đầu hiệu lực của minh chứng tính từ 00:00 giờ Việt Nam) */
const vnDate = (offsetDays: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(Date.now() + offsetDays * DAY));

/**
 * Luồng khép kín Phase 1 (UC-10 → UC-20 → UC-15 → UC-11 → UC-09 → UC-22) chạy HOÀN TOÀN qua API trên DB test,
 * không dùng dữ liệu seed: danh mục, loại chứng nhận, bộ tiêu chí, shop, sản phẩm, hồ sơ xanh đều do test tạo.
 * Tài khoản hỗ trợ được tạo trong CSDL. Hồ sơ shop của luồng chính do tài khoản được Admin cấp vai trò Seller gửi.
 */
describe('Kiểm duyệt xanh & quản lý danh mục — luồng khép kín (e2e)', () => {
  let app: INestApplication<App>;
  let db: PrismaService;
  const run = `gm${randomUUID().replace(/-/g, '').slice(0, 8)}`;
  const RUN = run.toUpperCase();
  const password = 'GreenShop@2026';
  const userIds: string[] = [];
  const shopIds: string[] = [];
  const categoryIds: string[] = [];
  const createdRuleVersions: number[] = [];
  let previousActiveCriteria: string[] = [];
  let certificationTypeId = '';

  let admin = '';
  let staff = '';
  let seller = '';
  let sellerId = '';
  let otherSeller = '';
  let customer = '';
  let customerId = '';
  let shopId = '';
  let parentCategoryId = '';
  let childCategoryId = '';
  let productId = '';
  const criterion: Record<'MATERIAL' | 'PACKAGING' | 'DURABILITY', string> = { MATERIAL: '', PACKAGING: '', DURABILITY: '' };
  const item: Record<string, string> = {};

  function api(method: Method, path: string, token?: string) {
    const call = request(app.getHttpServer())[method](`/api${path}`);
    return token ? call.set('Authorization', `Bearer ${token}`) : call;
  }

  async function login(identifier: string) {
    const res = await api('post', '/auth/login').send({ identifier, password }).expect(200);
    return res.body.data.access_token as string;
  }

  async function fixtureUser(role: 'ADMIN' | 'STAFF' | 'SELLER' | 'CUSTOMER') {
    const entry = await db.role.findUniqueOrThrow({ where: { name: role } });
    const email = `green.${run}.${userIds.length}@test.greenshopping.vn`;
    const user = await db.user.create({
      data: {
        email,
        fullName: `E2E ${role}`,
        passwordHash: await hashPassword(password),
        roles: { create: { roleId: entry.id } },
      },
    });
    userIds.push(user.id);
    return { id: user.id, token: await login(email) };
  }

  const criteriaSet = (weights: { MATERIAL: number; PACKAGING: number; DURABILITY: number }) => ({
    criteria: [
      { code: `E2E_${RUN}_MATERIAL`, name: `Vật liệu tái chế ${run}`, weight: weights.MATERIAL, isRequired: true },
      { code: `E2E_${RUN}_PACKAGING`, name: `Bao bì xanh ${run}`, weight: weights.PACKAGING, isRequired: false },
      { code: `E2E_${RUN}_DURABILITY`, name: `Độ bền và khả năng sửa chữa ${run}`, weight: weights.DURABILITY, isRequired: false },
    ],
  });

  async function publishCriteria(weights: { MATERIAL: number; PACKAGING: number; DURABILITY: number }) {
    const res = await api('put', '/green-criteria', admin).send(criteriaSet(weights)).expect(200);
    const set = res.body.data as {
      ruleVersion: number;
      criteria: { id: string; code: string; weight: number }[];
    };
    createdRuleVersions.push(set.ruleVersion);
    for (const row of set.criteria) {
      const key = row.code.replace(`E2E_${RUN}_`, '') as keyof typeof criterion;
      criterion[key] = row.id;
    }
    return set;
  }

  const dossier = async (token = seller) =>
    (await api('get', `/seller/products/${productId}`, token).expect(200)).body.data;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get(PrismaService);

    // Bảng role là dữ liệu lõi (seed core luôn chạy ở mọi môi trường) — DB test trống thì tạo bổ sung
    for (const name of ['CUSTOMER', 'SELLER', 'STAFF', 'ADMIN']) {
      await db.role.upsert({ where: { name }, update: {}, create: { name } });
    }
    admin = (await fixtureUser('ADMIN')).token;
    staff = (await fixtureUser('STAFF')).token;
    otherSeller = (await fixtureUser('SELLER')).token;
    const buyer = await fixtureUser('CUSTOMER');
    customer = buyer.token;
    customerId = buyer.id;
    previousActiveCriteria = (
      await db.greenCriterion.findMany({ where: { isActive: true }, select: { id: true } })
    ).map((row) => row.id);
  });

  afterAll(async () => {
    try {
      if (!db) return;
      // product → (cascade) ảnh, chứng nhận, minh chứng, tuyên bố, GreenEvaluation (+ detail)
      await db.product.deleteMany({ where: { shopId: { in: shopIds } } });
      await db.shop.deleteMany({ where: { id: { in: shopIds } } });
      for (const id of [...categoryIds].reverse()) await db.category.deleteMany({ where: { id } });
      if (certificationTypeId) await db.certification.deleteMany({ where: { id: certificationTypeId } });
      if (createdRuleVersions.length) {
        await db.greenCriterion.deleteMany({ where: { ruleVersion: { in: createdRuleVersions } } });
      }
      // Trả lại bộ tiêu chí đang áp dụng trước khi chạy suite (nếu có)
      if (previousActiveCriteria.length) {
        await db.greenCriterion.updateMany({
          where: { id: { in: previousActiveCriteria } },
          data: { isActive: true, effectiveTo: null },
        });
      }
      await db.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
      await db.auditLog.deleteMany({ where: { entityId: { in: [...userIds, ...shopIds, productId].filter(Boolean) } } });
      await db.productImageFile.deleteMany({ where: { uploadedById: { in: userIds } } });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await app?.close();
    }
  });

  // ------------------------------------------------------------------ UC-10
  describe('UC-10 — danh mục 2 cấp', () => {
    it('Staff/Admin tạo danh mục cha + con; không cho cấp 3; Customer không có quyền', async () => {
      await api('post', '/categories', customer).send({ name: `Cha ${run}` }).expect(403);
      const parent = await api('post', '/categories', admin).send({ name: `Nhà bếp ${run}` }).expect(201);
      parentCategoryId = parent.body.data.id;
      categoryIds.push(parentCategoryId);
      expect(parent.body.data.slug).toBe(`nha-bep-${run}`);

      const child = await api('post', '/categories', staff)
        .send({ name: `Bình nước ${run}`, parentId: parentCategoryId })
        .expect(201);
      childCategoryId = child.body.data.id;
      categoryIds.push(childCategoryId);

      const grandchild = await api('post', '/categories', admin)
        .send({ name: `Cấp ba ${run}`, parentId: childCategoryId })
        .expect(400);
      expect(grandchild.body.message).toContain('2 cấp');
      await api('post', '/categories', admin).send({ name: `Bình nước ${run}`, parentId: parentCategoryId }).expect(409);

      const tree = (await api('get', '/categories').expect(200)).body.data as { id: string; children: { id: string }[] }[];
      expect(tree.find((node) => node.id === parentCategoryId)?.children.map((c) => c.id)).toEqual([childCategoryId]);
    });
  });

  // ------------------------------------------------------------------ UC-20
  describe('UC-20 — loại chứng nhận & bộ tiêu chí xanh', () => {
    it('Staff thêm loại chứng nhận; trùng mã → 409', async () => {
      const res = await api('post', '/certifications', staff)
        .send({ name: `FSC ${run}`, issuer: 'Forest Stewardship Council', standardCode: `FSC-${RUN}` })
        .expect(201);
      certificationTypeId = res.body.data.id;
      await api('post', '/certifications', staff)
        .send({ name: `FSC khác ${run}`, issuer: 'X', standardCode: `FSC-${RUN}` })
        .expect(409);
      const publicList = (await api('get', '/certifications').expect(200)).body.data as { id: string }[];
      expect(publicList.some((row) => row.id === certificationTypeId)).toBe(true);
    });

    it('Chỉ ADMIN công bố bộ tiêu chí; tổng trọng số khác 100 → 400', async () => {
      await api('put', '/green-criteria', staff).send(criteriaSet({ MATERIAL: 50, PACKAGING: 30, DURABILITY: 20 })).expect(403);
      const invalid = await api('put', '/green-criteria', admin)
        .send(criteriaSet({ MATERIAL: 50, PACKAGING: 30, DURABILITY: 10 }))
        .expect(400);
      expect(invalid.body.message).toContain('100');

      const set = await publishCriteria({ MATERIAL: 50, PACKAGING: 30, DURABILITY: 20 });
      expect(set.criteria).toHaveLength(3);
      const active = (await api('get', '/green-criteria').expect(200)).body.data;
      expect(active.ruleVersion).toBe(set.ruleVersion);
      expect(active.totalWeight).toBe(100);
    });
  });

  // ------------------------------------------------------------------ UC-15
  describe('UC-15 — đăng ký và duyệt shop', () => {
    it('chỉ Seller được gửi hồ sơ mở shop và chỉ có một hồ sơ chờ duyệt', async () => {
      const email = `seller.${run}@test.greenshopping.vn`;
      const registered = await registerVerified(app, captureCodes(app), {
        fullName: 'Người bán E2E',
        dateOfBirth: '1995-05-20',
        phone: `09${randomInt(10_000_000, 99_999_999)}`,
        address: '1 Đường Xanh, TP.HCM',
        email,
        password,
        confirmPassword: password,
      });
      expect(registered.status).toBe(201);
      sellerId = registered.body.data.userId;
      userIds.push(sellerId);
      seller = await login(email);

      const application = { name: `Shop Xanh ${run}`, description: 'Gian hàng sản phẩm xanh.' };
      await api('post', '/shops', seller).send(application).expect(403);
      await api('patch', `/users/${sellerId}/roles`, admin).send({ role: 'SELLER' }).expect(200);
      await api('post', '/shops', seller).send({ name: `Shop ${run}`, brandColor: 'xanh' }).expect(400);
      const shop = await api('post', '/shops', seller).send(application).expect(201);
      shopId = shop.body.data.id;
      shopIds.push(shopId);
      expect(shop.body.data).toMatchObject({ status: 'PENDING', brandColor: null, slug: `shop-xanh-${run}` });
      await api('post', '/shops', seller).send({ name: `Shop thứ hai ${run}` }).expect(409);
    });

    it('Staff từ chối phải có lý do; duyệt mở shop giữ nguyên vai trò của chủ shop', async () => {
      const queue = (await api('get', '/shop-approvals', staff).expect(200)).body.data;
      expect(queue.items.some((row: { id: string }) => row.id === shopId)).toBe(true);
      await api('post', `/shop-approvals/${shopId}/reject`, staff).send({ reason: '' }).expect(400);

      const approved = await api('post', `/shop-approvals/${shopId}/approve`, staff).expect(200);
      expect(approved.body.data.grantedSellerRole).toBe(false);
      expect(approved.body.data.shop.status).toBe('ACTIVE');
      expect(approved.body.data.shop.verifiedAt).toBeTruthy();
      await api('post', `/shop-approvals/${shopId}/approve`, staff).expect(409);

      const roles = await db.userRole.findMany({ where: { userId: sellerId }, select: { role: { select: { name: true } } } });
      expect(roles.map((row) => row.role.name)).toEqual(['SELLER']);
      expect(await db.auditLog.count({ where: { action: 'SHOP_APPROVE', entityId: shopId } })).toBe(1);
      expect(await db.auditLog.count({ where: { action: 'ROLE_GRANT', entityId: sellerId } })).toBe(0);

      const mine = (await api('get', '/shops/mine', seller).expect(200)).body.data;
      expect(mine[0]).toMatchObject({ id: shopId, status: 'ACTIVE' });
    });

    it('hồ sơ cũ của Customer chỉ có thể được từ chối khi chủ shop chưa có vai trò Seller', async () => {
      const legacy = await db.shop.create({
        data: { ownerId: customerId, name: 'Shop cũ', slug: `shop-cu-${run}`, status: 'PENDING' },
      });
      shopIds.push(legacy.id);

      await api('post', `/shop-approvals/${legacy.id}/approve`, staff).expect(409);
      await api('patch', `/shops/${legacy.id}/review`, staff)
        .send({ expectedName: legacy.name, expectedDescription: legacy.description, status: 'ACTIVE' })
        .expect(409);
      const current = await db.shop.findUniqueOrThrow({ where: { id: legacy.id } });
      expect(current).toMatchObject({ status: 'PENDING', verifiedAt: null });
      const roles = await db.userRole.findMany({ where: { userId: customerId }, select: { role: { select: { name: true } } } });
      expect(roles.map((row) => row.role.name)).toEqual(['CUSTOMER']);
      await api('post', `/shop-approvals/${legacy.id}/reject`, staff)
        .send({ reason: 'Tài khoản chưa có vai trò Người bán' })
        .expect(200);
    });
  });

  // ------------------------------------------------------------------ UC-11
  describe('UC-11 — sản phẩm và hồ sơ xanh của Seller', () => {
    it('tạo sản phẩm DRAFT; Seller khác bị chặn (ShopOwnershipGuard → 403); DRAFT không ẩn/hiện được', async () => {
      const res = await api('post', `/seller/shops/${shopId}/products`, seller)
        .send({
          name: `Bình thủy tinh tái chế ${run}`,
          description: 'Bình nước 500ml làm từ thủy tinh tái chế.',
          price: 189000,
          stock: 25,
          weightGrams: 450,
          categoryId: childCategoryId,
          images: ['/shopping/bottle.png', 'https://example.com/bottle-2.png'],
        })
        .expect(201);
      productId = res.body.data.id;
      expect(res.body.data).toMatchObject({ status: 'DRAFT', price: '189000', weightGrams: 450, imageUrl: '/shopping/bottle.png' });
      await api('patch', `/seller/products/${productId}`, seller).send({ weightGrams: 0 }).expect(400);
      await api('patch', `/seller/products/${productId}`, seller).send({ weightGrams: 0.5 }).expect(400);
      await api('patch', `/seller/products/${productId}`, seller).send({ weightGrams: '450' }).expect(400);
      const cleared = await api('patch', `/seller/products/${productId}`, seller).send({ weightGrams: null }).expect(200);
      expect(cleared.body.data.weightGrams).toBeNull();
      await api('patch', `/seller/products/${productId}`, seller).send({ weightGrams: 500 }).expect(200);
      const dossier = await api('get', `/seller/products/${productId}`, seller).expect(200);
      expect(dossier.body.data.product.weightGrams).toBe(500);

      await api('get', `/seller/products/${productId}`, otherSeller).expect(403);
      await api('patch', `/seller/products/${productId}`, otherSeller).send({ price: 1 }).expect(403);
      await api('post', `/seller/shops/${shopId}/products`, otherSeller)
        .send({ name: 'X', description: 'X', price: 1, stock: 1, images: ['/a.png'] })
        .expect(403);
      await api('patch', `/seller/products/${productId}/visibility`, seller).send({ visible: true }).expect(409);
    });

    it('gửi duyệt khi thiếu minh chứng tiêu chí bắt buộc → 400', async () => {
      const res = await api('post', `/seller/products/${productId}/submit`, seller).expect(400);
      expect(res.body.message).toContain('Vật liệu tái chế');
    });

    it('khai báo chứng nhận, minh chứng, tuyên bố; Green Score dự kiến; gửi duyệt → PENDING_REVIEW', async () => {
      const cert = await api('post', `/seller/products/${productId}/certifications`, seller)
        .send({
          certificationId: certificationTypeId,
          certificateNumber: `FSC-${RUN}-1`,
          issuedAt: dateOnly(-30),
          expiresAt: dateOnly(365),
          documentUrl: 'https://example.com/fsc.pdf',
        })
        .expect(201);
      item.cert = cert.body.data.id;
      expect(cert.body.data).toMatchObject({ verificationStatus: 'PENDING', versionNo: 1 });

      const evidence = (key: keyof typeof criterion) =>
        api('post', `/seller/products/${productId}/evidences`, seller).send({
          criterionId: criterion[key],
          documentUrl: `https://example.com/${key.toLowerCase()}.pdf`,
          source: 'SGS Việt Nam',
          validFrom: vnDate(0),
          validTo: dateOnly(200),
        });
      item.material = (await evidence('MATERIAL').expect(201)).body.data.id;
      item.packaging = (await evidence('PACKAGING').expect(201)).body.data.id;
      item.durability = (await evidence('DURABILITY').expect(201)).body.data.id;
      await evidence('PACKAGING').expect(409); // mỗi tiêu chí một hồ sơ chờ duyệt

      const claim = await api('post', `/seller/products/${productId}/claims`, seller)
        .send({
          claimType: 'RECYCLED',
          claimTitle: 'Thân bình 100% thủy tinh tái chế',
          claimContent: 'Toàn bộ thân bình được nấu lại từ thủy tinh thu gom sau tiêu dùng.',
        })
        .expect(201);
      item.claim = claim.body.data.id;

      const preview = (await api('get', `/seller/products/${productId}/green-score-preview`, seller).expect(200)).body.data;
      expect(preview.projected).toMatchObject({ status: 'PUBLISHED', weightedScore: 100 });
      expect(preview.current).toMatchObject({ status: 'INCOMPLETE', score: null });

      const submitted = await api('post', `/seller/products/${productId}/submit`, seller).expect(200);
      expect(submitted.body.data.product.status).toBe('PENDING_REVIEW');
      await api('patch', `/seller/products/${productId}`, seller).send({ stock: 30 }).expect(409);
      await api('get', `/products/${productId}`).expect(404); // chưa duyệt → không công khai
    });
  });

  // ------------------------------------------------------------------ UC-09
  describe('UC-09 — kiểm duyệt từng hồ sơ, tính Green Score, tác vụ hết hạn', () => {
    it('hàng đợi có sản phẩm; từ chối thiếu lý do → 400; lượt duyệt tự hoàn tất khi hết hồ sơ chờ', async () => {
      const queue = (await api('get', '/green-moderation/queue', staff).expect(200)).body.data;
      expect(queue.items.find((row: { id: string }) => row.id === productId)?.pending).toEqual({
        certifications: 1,
        evidences: 3,
        claims: 1,
      });
      await api('get', '/green-moderation/queue', seller).expect(403);

      const { name, shop } = await db.product.findUniqueOrThrow({
        where: { id: productId }, select: { name: true, shop: { select: { name: true } } },
      });
      const search = async (text: string) => {
        const { items, meta } = (await api('get', '/green-moderation/queue', staff).query({ search: text }).expect(200)).body.data;
        expect(meta.total).toBe(items.length);
        return (items as { id: string }[]).map(({ id }) => id);
      };
      expect(await search(` ${name.toUpperCase()} `)).toContain(productId);
      expect(await search(shop.name)).toContain(productId);
      expect(await search(`không có ${run}`)).toEqual([]);

      await api('patch', `/green-moderation/evidences/${item.packaging}`, staff).send({ decision: 'REJECTED' }).expect(400);
      const rejected = await api('patch', `/green-moderation/evidences/${item.packaging}`, staff)
        .send({ decision: 'REJECTED', reviewNote: 'Tài liệu không thể hiện vật liệu bao bì.' })
        .expect(200);
      expect(rejected.body.data.round).toMatchObject({ completed: false, remaining: 4 });

      await api('patch', `/green-moderation/certifications/${item.cert}`, staff).send({ decision: 'APPROVED' }).expect(200);
      await api('patch', `/green-moderation/claims/${item.claim}`, staff).send({ decision: 'APPROVED' }).expect(200);
      const durabilityPath = `/green-moderation/evidences/${item.durability}`;
      await api('patch', durabilityPath, seller).send({ decision: 'APPROVED', score: 85 }).expect(403);
      for (const score of [-1, 101, 84.5, '85', null]) {
        await api('patch', durabilityPath, staff).send({ decision: 'APPROVED', score }).expect(400);
      }
      await api('patch', durabilityPath, staff).send({ decision: 'APPROVED', score: 85 }).expect(200);
      const last = await api('patch', `/green-moderation/evidences/${item.material}`, staff)
        .send({ decision: 'APPROVED', score: 90 })
        .expect(200);
      expect(last.body.data.round).toMatchObject({
        completed: true,
        productStatus: 'ACTIVE',
        evaluation: { version: 1, status: 'PUBLISHED', score: 62 },
      });
      await api('patch', `/green-moderation/evidences/${item.material}`, staff).send({ decision: 'REJECTED', reviewNote: 'Đổi ý sau khi đã duyệt' }).expect(409);
    });

    it('X-01: chuông của người bán báo minh chứng bị từ chối kèm lý do, tuyên bố được duyệt, chứng nhận sắp hết hạn', async () => {
      interface Item { id: string; type: string; title: string; message: string; href: string; unread: boolean }
      const href = `/seller/products/${productId}`;
      const dossierItems = async (token: string) =>
        ((await api('get', '/notifications', token).expect(200)).body.data.items as Item[])
          .filter((entry) => entry.type === 'GREEN_DOSSIER' && entry.href === href);
      const { name } = await db.product.findUniqueOrThrow({ where: { id: productId }, select: { name: true } });
      const { criterion } = await db.productGreenEvidence.findUniqueOrThrow({
        where: { id: item.packaging }, select: { criterion: { select: { name: true } } },
      });

      const mine = await dossierItems(seller);
      expect(mine).toContainEqual(expect.objectContaining({
        id: `evidence-review:${item.packaging}`,
        title: 'Minh chứng bị từ chối',
        message: `${name} · Tiêu chí ${criterion.name}. Lý do: Tài liệu không thể hiện vật liệu bao bì.`,
        unread: true,
      }));
      expect(mine).toContainEqual(expect.objectContaining({ id: `claim-review:${item.claim}`, title: 'Tuyên bố xanh đã được duyệt' }));
      expect(mine.filter((entry) => entry.title === 'Minh chứng đã được duyệt')).toHaveLength(2);
      // Chỉ chủ shop thấy; khách và người bán khác không thấy
      expect(await dossierItems(otherSeller)).toEqual([]);
      expect(await dossierItems(customer)).toEqual([]);

      // Chứng nhận đã duyệt còn 10 ngày hiệu lực → "sắp hết hạn", dùng chung quy tắc với cảnh báo hồ sơ xanh
      const { expiresAt } = await db.productCertification.findUniqueOrThrow({ where: { id: item.cert } });
      const soon = new Date(`${new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10)}T00:00:00.000Z`);
      await db.productCertification.update({ where: { id: item.cert }, data: { expiresAt: soon } });
      try {
        const [day, month, year] = [soon.getUTCDate(), soon.getUTCMonth() + 1, soon.getUTCFullYear()].map((part) =>
          String(part).padStart(2, '0'),
        );
        expect(await dossierItems(seller)).toContainEqual(expect.objectContaining({
          id: `green-expiry:EXPIRING_SOON:${item.cert}`,
          title: expect.stringMatching(/^Chứng nhận .+ sắp hết hạn$/),
          message: `${name} · Hết hạn ngày ${day}/${month}/${year}`,
        }));
      } finally {
        await db.productCertification.update({ where: { id: item.cert }, data: { expiresAt } });
      }
    });

    it('Storefront hiển thị Green Score, chứng nhận, minh chứng, tuyên bố đã duyệt còn hiệu lực', async () => {
      const detail = (await api('get', `/products/${productId}`).expect(200)).body.data;
      expect(detail.greenScore).toBe(62);
      expect(detail.approvedCertifications).toEqual([expect.objectContaining({ certificateNumber: `FSC-${RUN}-1` })]);
      expect(detail.greenClaims).toEqual([expect.objectContaining({ type: 'RECYCLED' })]);
      expect(detail.greenEvidences.map((row: { criterionCode: string }) => row.criterionCode).sort()).toEqual([
        `E2E_${RUN}_DURABILITY`, `E2E_${RUN}_MATERIAL`,
      ]);
      expect(detail.greenBreakdown.criteria).toHaveLength(3);
      expect(detail.greenBreakdown.criteria).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: `E2E_${RUN}_DURABILITY`, score: 85, weight: 20, weightedScore: 17 }),
        expect.objectContaining({ code: `E2E_${RUN}_MATERIAL`, score: 90, weight: 50, weightedScore: 45 }),
        expect.objectContaining({ code: `E2E_${RUN}_PACKAGING`, score: 0, weight: 30, weightedScore: 0 }),
      ]));
      const listed = (await api('get', `/products?search=${run}`).expect(200)).body.data;
      expect(listed.items.map((row: { id: string }) => row.id)).toEqual([productId]);

      const own = await dossier();
      expect(own.evidences.find((row: { id: string }) => row.id === item.packaging)).toMatchObject({
        verificationStatus: 'REJECTED',
        reviewNote: 'Tài liệu không thể hiện vật liệu bao bì.',
      });
    });

    it('nộp lại minh chứng khi đang bán → duyệt → GreenEvaluation version 2, version 1 SUPERSEDED', async () => {
      const again = await api('post', `/seller/products/${productId}/evidences`, seller)
        .send({
          criterionId: criterion.PACKAGING,
          documentUrl: 'https://example.com/packaging-v2.pdf',
          validFrom: vnDate(0),
          validTo: dateOnly(300),
        })
        .expect(201);
      const queue = (await api('get', '/green-moderation/queue', staff).expect(200)).body.data;
      expect(queue.items.some((row: { id: string; status: string }) => row.id === productId && row.status === 'ACTIVE')).toBe(true);

      const reviewed = await api('patch', `/green-moderation/evidences/${again.body.data.id}`, staff)
        .send({ decision: 'APPROVED' })
        .expect(200);
      expect(reviewed.body.data.round.evaluation).toMatchObject({ version: 2, score: 92, status: 'PUBLISHED' });

      const own = await dossier();
      expect(own.evaluations.map((row: { version: number; status: string }) => [row.version, row.status])).toEqual([
        [2, 'PUBLISHED'],
        [1, 'SUPERSEDED'],
      ]);
    });

    it('đổi bộ tiêu chí → rule_version mới, phiên bản cũ đóng; đánh giá lịch sử giữ trọng số cũ', async () => {
      const before = createdRuleVersions[0];
      const next = await publishCriteria({ MATERIAL: 40, PACKAGING: 40, DURABILITY: 20 });
      expect(next.ruleVersion).toBe(before + 1);
      const old = await db.greenCriterion.findMany({ where: { ruleVersion: before } });
      expect(old.every((row) => !row.isActive && row.effectiveTo !== null)).toBe(true);

      const recomputed = await api('post', `/green-moderation/products/${productId}/complete`, staff).expect(200);
      expect(recomputed.body.data.evaluation).toMatchObject({ version: 3, score: 93 }); // 36 + 40 + 17 theo bộ mới

      const own = await dossier();
      const v2 = own.evaluations.find((row: { version: number }) => row.version === 2);
      expect(
        v2.details.map((row: { code: string; weight: number; ruleVersion: number }) => [row.code.replace(`E2E_${RUN}_`, ''), row.weight, row.ruleVersion]),
      ).toEqual([
        ['DURABILITY', 20, before],
        ['MATERIAL', 50, before],
        ['PACKAGING', 30, before],
      ]);
    });

    it('tác vụ định kỳ: minh chứng bắt buộc quá hạn → EXPIRED, đánh giá mới INCOMPLETE (evaluated_by NULL), ẩn điểm', async () => {
      await db.productGreenEvidence.update({
        where: { id: item.material },
        data: { validFrom: new Date(Date.now() - 400 * DAY), validTo: new Date(Date.now() - DAY) },
      });
      const sweep = (await api('post', '/green-moderation/expiry-sweep', staff).expect(200)).body.data;
      expect(sweep.expiredEvidences).toBeGreaterThanOrEqual(1);

      const own = await dossier();
      expect(own.evidences.find((row: { id: string }) => row.id === item.material).verificationStatus).toBe('EXPIRED');
      expect(own.evaluations[0]).toMatchObject({ version: 4, status: 'INCOMPLETE', score: null, evaluatedBy: null });
      expect(own.product).toMatchObject({ greenScore: null, greenEvaluationStatus: 'INCOMPLETE' });

      const detail = (await api('get', `/products/${productId}`).expect(200)).body.data;
      expect(detail.greenScore).toBeNull();
      expect(detail.greenBreakdown).toBeNull();
      const alerts = (await api('get', '/seller/green-alerts', seller).expect(200)).body.data;
      expect(alerts).toEqual(expect.arrayContaining([expect.objectContaining({ itemId: item.material, type: 'EXPIRED' })]));
    });
  });

  // ------------------------------------------------------------------ UC-22
  describe('UC-22 — tạm gỡ và khôi phục sản phẩm vi phạm', () => {
    it('Staff tạm gỡ (lý do bắt buộc) → ẩn khỏi tìm kiếm/giỏ; Staff không khôi phục được; Admin khôi phục', async () => {
      await api('post', `/green-moderation/products/${productId}/suspend`, staff).send({}).expect(400);
      const suspended = await api('post', `/green-moderation/products/${productId}/suspend`, staff)
        .send({ reason: 'Ảnh sản phẩm dùng nhãn chưa được cấp.' })
        .expect(200);
      expect(suspended.body.data).toMatchObject({ status: 'SUSPENDED', suspendedReason: 'Ảnh sản phẩm dùng nhãn chưa được cấp.' });

      await api('get', `/products/${productId}`).expect(404);
      expect((await api('get', `/products?search=${run}`).expect(200)).body.data.meta.total).toBe(0);
      await api('post', '/cart/items', customer).send({ productId, quantity: 1 }).expect(404);
      await api('patch', `/seller/products/${productId}/visibility`, seller).send({ visible: true }).expect(409);

      await api('post', `/green-moderation/products/${productId}/restore`, staff).send({}).expect(403);
      const restored = await api('post', `/green-moderation/products/${productId}/restore`, admin)
        .send({ note: 'Đã kiểm tra lại' })
        .expect(200);
      expect(restored.body.data).toMatchObject({ status: 'ACTIVE', suspendedReason: null });
      expect(await db.auditLog.count({ where: { entityId: productId, action: { in: ['PRODUCT_SUSPEND', 'PRODUCT_RESTORE'] } } })).toBe(2);
    });

    it('Seller sửa sản phẩm bị gỡ và gửi duyệt lại → PENDING_REVIEW → Staff duyệt → ACTIVE, xóa lý do', async () => {
      await api('post', `/green-moderation/products/${productId}/suspend`, staff)
        .send({ reason: 'Mô tả sai về chất liệu.' })
        .expect(200);
      await api('patch', `/seller/products/${productId}`, seller)
        .send({ description: 'Bình nước 500ml, thân thủy tinh tái chế, nắp tre.' })
        .expect(200);
      // Minh chứng bắt buộc đã EXPIRED → phải nộp lại trước khi gửi duyệt
      await api('post', `/seller/products/${productId}/submit`, seller).expect(400);
      const renewed = await api('post', `/seller/products/${productId}/evidences`, seller)
        .send({ criterionId: criterion.MATERIAL, documentUrl: 'https://example.com/material-v2.pdf', validFrom: vnDate(0), validTo: dateOnly(400) })
        .expect(201);
      expect((await api('post', `/seller/products/${productId}/submit`, seller).expect(200)).body.data.product.status).toBe(
        'PENDING_REVIEW',
      );

      const done = await api('patch', `/green-moderation/evidences/${renewed.body.data.id}`, staff)
        .send({ decision: 'APPROVED' })
        .expect(200);
      expect(done.body.data.round).toMatchObject({ completed: true, productStatus: 'ACTIVE', evaluation: { score: 97 } });
      const detail = (await api('get', `/products/${productId}`).expect(200)).body.data;
      expect(detail.greenScore).toBe(97);
      expect((await dossier()).product.suspendedReason).toBeNull();
    });

    it('Seller ẩn/hiện sản phẩm ACTIVE ⇄ HIDDEN', async () => {
      expect((await api('patch', `/seller/products/${productId}/visibility`, seller).send({ visible: false }).expect(200)).body.data.status).toBe('HIDDEN');
      await api('get', `/products/${productId}`).expect(404);
      expect((await api('patch', `/seller/products/${productId}/visibility`, seller).send({ visible: true }).expect(200)).body.data.status).toBe('ACTIVE');
    });
  });

  // ------------------------------------------------------------------ Tài liệu minh chứng: URL hoặc tệp
  describe('UC-11 — tài liệu minh chứng là URL hoặc tệp PDF/ảnh (riêng tư)', () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 2)]);
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(16, 3)]);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
    let docProductId = '';
    let criterionId = '';

    const download = (path: string, token?: string) =>
      api('get', path, token)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        });
    const evidenceForm = () =>
      api('post', `/seller/products/${docProductId}/evidences`, seller).field({
        criterionId,
        validFrom: vnDate(0),
        validTo: dateOnly(200),
      });

    beforeAll(async () => {
      const created = await api('post', `/seller/shops/${shopId}/products`, seller)
        .send({ name: `Túi vải ${run}`, description: 'Túi vải canvas.', price: 99000, stock: 5, images: ['/a.png'] })
        .expect(201);
      docProductId = created.body.data.id;
      const active = await db.greenCriterion.findFirstOrThrow({
        where: { isActive: true, code: { startsWith: `E2E_${RUN}_` } },
        select: { id: true },
      });
      criterionId = active.id;
    });

    it('minh chứng tiêu chí: thiếu tài liệu, hai nguồn, sai định dạng → 400; quá 5 MiB → 413', async () => {
      await evidenceForm().expect(400);
      await evidenceForm().field('documentUrl', 'https://example.com/a.pdf').attach('document', png, 'a.png').expect(400);
      await evidenceForm().attach('document', Buffer.from('chỉ là văn bản'), 'fake.png').expect(400);
      await evidenceForm().attach('document', Buffer.alloc(5 * 1024 * 1024 + 1), 'large.pdf').expect(413);
      expect(await db.productGreenEvidence.count({ where: { productId: docProductId } })).toBe(0);
    });

    it('minh chứng tiêu chí bằng ảnh: lưu MIME theo chữ ký tệp; chỉ chủ shop và Staff tải được', async () => {
      const res = await evidenceForm().attach('document', png, 'chung-nhan.jpg').expect(201);
      expect(res.body.data).toMatchObject({ documentType: 'FILE', documentUrl: null, documentMime: 'image/png' });
      expect(res.body.data).not.toHaveProperty('documentFile');
      const path = `/green-documents/evidences/${res.body.data.id as string}`;
      await api('get', path).expect(401);
      await api('get', path, customer).expect(403);
      await api('get', path, otherSeller).expect(404);
      for (const token of [seller, staff]) {
        const file = await download(path, token)
          .expect('Content-Type', /image\/png/)
          .expect('Content-Disposition', /attachment; filename="minh-chung\.png"/)
          .expect('X-Content-Type-Options', 'nosniff')
          .expect(200);
        expect(file.body).toEqual(png);
      }
      const queue = await api('get', `/green-moderation/products/${docProductId}`, staff).expect(200);
      expect(queue.body.data.evidences).toContainEqual(expect.objectContaining({ id: res.body.data.id, documentType: 'FILE' }));
      await api('delete', `/seller/products/${docProductId}/evidences/${res.body.data.id as string}`, seller).expect(200);

      const webpEvidence = await evidenceForm().attach('document', webp, 'a.webp').expect(201);
      expect(webpEvidence.body.data.documentMime).toBe('image/webp');
      await api('delete', `/seller/products/${docProductId}/evidences/${webpEvidence.body.data.id as string}`, seller).expect(200);
      const viaUrl = await api('post', `/seller/products/${docProductId}/evidences`, seller)
        .send({ criterionId, documentUrl: 'https://example.com/r.pdf', validFrom: vnDate(0), validTo: dateOnly(200) })
        .expect(201);
      expect(viaUrl.body.data).toMatchObject({ documentType: 'URL', documentMime: null });
      await api('get', `/green-documents/evidences/${viaUrl.body.data.id as string}`, seller).expect(404);
    });

    it('tuyên bố xanh: tệp PDF → thay bằng URL → thay bằng ảnh; sửa không kèm tài liệu thì giữ nguyên', async () => {
      const claimPath = `/seller/products/${docProductId}/claims`;
      const fields = { claimType: 'RECYCLED', claimTitle: 'Vải tái chế 100%', claimContent: 'Sợi vải được kéo từ chai nhựa thu gom.' };
      await api('post', claimPath, seller).field({ ...fields, evidenceUrl: 'https://example.com/c.pdf' }).attach('document', pdf, 'c.pdf').expect(400);

      const created = await api('post', claimPath, seller).field(fields).attach('document', pdf, 'c.pdf').expect(201);
      const claimId = created.body.data.id as string;
      expect(created.body.data).toMatchObject({ evidenceUrl: null, evidenceMime: 'application/pdf' });
      expect(created.body.data).not.toHaveProperty('evidenceFile');
      const filePath = `/green-documents/claims/${claimId}`;
      await api('get', filePath, otherSeller).expect(404);
      const file = await download(filePath, staff).expect('Content-Type', /application\/pdf/).expect(200);
      expect(file.body).toEqual(pdf);

      const toUrl = await api('patch', `${claimPath}/${claimId}`, seller).send({ evidenceUrl: 'https://example.com/c2.pdf' }).expect(200);
      expect(toUrl.body.data).toMatchObject({ evidenceUrl: 'https://example.com/c2.pdf', evidenceMime: null });
      await api('get', filePath, seller).expect(404);

      const toImage = await api('patch', `${claimPath}/${claimId}`, seller).field({ claimTitle: 'Vải tái chế 100% (bổ sung)' }).attach('document', jpeg, 'c.jpg').expect(200);
      expect(toImage.body.data).toMatchObject({ evidenceUrl: null, evidenceMime: 'image/jpeg', claimTitle: 'Vải tái chế 100% (bổ sung)' });
      const kept = await api('patch', `${claimPath}/${claimId}`, seller).send({ claimContent: 'Sợi vải kéo từ chai PET thu gom tại Việt Nam.' }).expect(200);
      expect(kept.body.data).toMatchObject({ evidenceUrl: null, evidenceMime: 'image/jpeg' });
      const image = await download(filePath, seller).expect('Content-Type', /image\/jpeg/).expect(200);
      expect(image.body).toEqual(jpeg);

      const noEvidence = await api('post', claimPath, seller).send(fields).expect(201);
      expect(noEvidence.body.data).toMatchObject({ evidenceUrl: null, evidenceMime: null });
    });
  });

  // ------------------------------------------------------------------ Ngày bắt đầu hiệu lực của minh chứng
  describe('UC-11 — ngày bắt đầu hiệu lực tự do: quá khứ tính ngay, tương lai tính điểm công bố từ ngày đó', () => {
    let laterProductId = '';
    let laterEvidenceId = '';
    const startsOn = vnDate(30);
    const laterDossier = async () => (await api('get', `/seller/products/${laterProductId}`, seller).expect(200)).body.data;

    beforeAll(async () => {
      const created = await api('post', `/seller/shops/${shopId}/products`, seller)
        .send({
          name: `Hộp cơm tre ${run}`,
          description: 'Hộp cơm làm từ sợi tre.',
          price: 120000,
          stock: 10,
          categoryId: childCategoryId,
          images: ['/shopping/lunchbox.png'],
        })
        .expect(201);
      laterProductId = created.body.data.id;
    });

    it('ngày bắt đầu ở quá khứ và ngày cấp chứng nhận ở tương lai đều được nhận (ngày bắt đầu tự do)', async () => {
      const past = await api('post', `/seller/products/${laterProductId}/evidences`, seller)
        .send({ criterionId: criterion.PACKAGING, documentUrl: 'https://example.com/old.pdf', validFrom: vnDate(-400), validTo: dateOnly(200) })
        .expect(201);
      expect(past.body.data).toMatchObject({ isUpcoming: false, isExpired: false });
      const preview = (await api('get', `/seller/products/${laterProductId}/green-score-preview`, seller).expect(200)).body.data;
      expect(preview.projected.details).toContainEqual(
        expect.objectContaining({ evidenceId: past.body.data.id, startsOn: null, weightedScore: 40 }),
      );

      const cert = await api('post', `/seller/products/${laterProductId}/certifications`, seller)
        .send({
          certificationId: certificationTypeId,
          certificateNumber: `FSC-${RUN}-LATER`,
          issuedAt: dateOnly(10),
          expiresAt: dateOnly(400),
          documentUrl: 'https://example.com/fsc-later.pdf',
        })
        .expect(201);
      // Dọn để lượt duyệt ở bước sau chỉ còn minh chứng tiêu chí bắt buộc
      await api('delete', `/seller/products/${laterProductId}/evidences/${past.body.data.id as string}`, seller).expect(200);
      await api('delete', `/seller/products/${laterProductId}/certifications/${cert.body.data.id as string}`, seller).expect(200);
    });

    it('ngày tương lai: điểm dự kiến tính ngay, gửi duyệt được; điểm công bố chưa tính cho tới ngày hiệu lực', async () => {
      const created = await api('post', `/seller/products/${laterProductId}/evidences`, seller)
        .send({ criterionId: criterion.MATERIAL, documentUrl: 'https://example.com/later.pdf', validFrom: startsOn, validTo: dateOnly(400) })
        .expect(201);
      laterEvidenceId = created.body.data.id;
      expect(created.body.data).toMatchObject({ validFrom: startsOn, isUpcoming: true, isExpired: false });

      const preview = (await api('get', `/seller/products/${laterProductId}/green-score-preview`, seller).expect(200)).body.data;
      expect(preview.projected).toMatchObject({ status: 'PUBLISHED', weightedScore: 40, missingRequired: [] });
      expect(preview.projected.details).toContainEqual(
        expect.objectContaining({ evidenceId: laterEvidenceId, pending: true, startsOn }),
      );
      await api('post', `/seller/products/${laterProductId}/submit`, seller).expect(200);

      const reviewed = await api('patch', `/green-moderation/evidences/${laterEvidenceId}`, staff)
        .send({ decision: 'APPROVED' })
        .expect(200);
      expect(reviewed.body.data.round).toMatchObject({
        completed: true,
        productStatus: 'ACTIVE',
        evaluation: { version: 1, status: 'INCOMPLETE', score: null },
      });
      const own = await laterDossier();
      expect(own.preview.current.details).toContainEqual(
        expect.objectContaining({ evidenceId: null, startsOn, explanation: expect.stringContaining('chưa đến ngày hiệu lực') }),
      );
      expect(own.evaluations[0].explanation).toContain('minh chứng có hiệu lực từ');
      const detail = (await api('get', `/products/${laterProductId}`).expect(200)).body.data;
      expect(detail.greenEvidences).toEqual([]);
    });

    it('đến ngày hiệu lực: tác vụ định kỳ tự tính lại đúng một lần → PUBLISHED (evaluated_by NULL)', async () => {
      // Giả lập thời gian trôi qua: ngày bắt đầu về hôm nay, lùi mốc đánh giá hiện hành về trước ngày đó
      await db.productGreenEvidence.update({
        where: { id: laterEvidenceId },
        data: { validFrom: new Date(`${vnDate(0)}T00:00:00.000Z`) },
      });
      await db.greenEvaluation.updateMany({
        where: { productId: laterProductId, status: { not: 'SUPERSEDED' } },
        data: { evaluatedAt: new Date(Date.now() - 2 * DAY) },
      });

      const sweep = (await api('post', '/green-moderation/expiry-sweep', staff).expect(200)).body.data;
      expect(sweep.activatedProducts).toBeGreaterThanOrEqual(1);
      const own = await laterDossier();
      expect(own.evaluations[0]).toMatchObject({ version: 2, status: 'PUBLISHED', score: 40, evaluatedBy: null });
      expect(own.evidences[0]).toMatchObject({ id: laterEvidenceId, isUpcoming: false });

      await api('post', '/green-moderation/expiry-sweep', staff).expect(200);
      expect((await laterDossier()).evaluations[0].version).toBe(2);
    });
  });

  // ------------------------------------------------------------------ GS-11
  describe('GS-11 — hai Staff duyệt đồng thời hai hồ sơ cuối của cùng sản phẩm', () => {
    /** Số yêu cầu đang chờ khóa dòng product (SELECT … FOR UPDATE còn chạy), không tính phiên đang hỏi. */
    async function productLockWaiters() {
      const [row] = await db.$queryRaw<{ waiting: bigint | number }[]>`
        SELECT COUNT(*) AS waiting FROM information_schema.PROCESSLIST
        WHERE ID <> CONNECTION_ID() AND INFO LIKE '%FROM product WHERE product_id%FOR UPDATE%'`;
      return Number(row.waiting);
    }

    it('cả hai cùng đọc hồ sơ trước khi có khóa: sau commit còn 0 hồ sơ chờ, sản phẩm ACTIVE, đúng một GreenEvaluation', async () => {
      const created = await api('post', `/seller/shops/${shopId}/products`, seller)
        .send({
          name: `Bình giữ nhiệt duyệt song song ${run}`,
          description: 'Sản phẩm cho ca duyệt đồng thời.',
          price: 150000,
          stock: 5,
          categoryId: childCategoryId,
          images: ['/shopping/lunchbox.png'],
        })
        .expect(201);
      const racedId = created.body.data.id as string;
      const evidenceId = (
        await api('post', `/seller/products/${racedId}/evidences`, seller)
          .send({ criterionId: criterion.MATERIAL, documentUrl: 'https://example.com/race.pdf', validFrom: vnDate(0), validTo: dateOnly(200) })
          .expect(201)
      ).body.data.id as string;
      const claimId = (
        await api('post', `/seller/products/${racedId}/claims`, seller)
          .send({
            claimType: 'RECYCLED',
            claimTitle: 'Vỏ bình thép tái chế',
            claimContent: 'Vỏ bình làm từ thép không gỉ tái chế sau tiêu dùng.',
          })
          .expect(201)
      ).body.data.id as string;
      await api('post', `/seller/products/${racedId}/submit`, seller).expect(200);
      const secondStaff = (await fixtureUser('STAFF')).token;

      // Một phiên khác giữ khóa sản phẩm: hai yêu cầu duyệt cùng đọc hồ sơ (mở snapshot) rồi cùng chờ khóa. Nhả khóa
      // khi thấy đủ hai yêu cầu đang chờ → thứ tự xấu nhất được ép, không phụ thuộc may rủi.
      let reviews: Promise<request.Response>[] = [];
      await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT product_id FROM product WHERE product_id = ${racedId} FOR UPDATE`;
          reviews = [
            api('patch', `/green-moderation/evidences/${evidenceId}`, staff).send({ decision: 'APPROVED' }).then((res) => res),
            api('patch', `/green-moderation/claims/${claimId}`, secondStaff).send({ decision: 'APPROVED' }).then((res) => res),
          ];
          const deadline = Date.now() + 10_000;
          while ((await productLockWaiters()) < 2) {
            if (Date.now() > deadline) throw new Error('Hai yêu cầu duyệt chưa cùng chờ khóa sản phẩm');
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
        },
        { timeout: 20_000 },
      );
      const responses = await Promise.all(reviews);
      expect(responses.map((res) => res.status)).toEqual([200, 200]);
      const rounds = responses.map((res) => res.body.data.round as { completed: boolean; remaining: number });
      expect(rounds.filter((round) => round.completed)).toHaveLength(1);

      const pending = await Promise.all([
        db.productGreenEvidence.count({ where: { productId: racedId, verificationStatus: 'PENDING' } }),
        db.greenClaim.count({ where: { productId: racedId, status: 'PENDING' } }),
      ]);
      expect(pending).toEqual([0, 0]);
      expect((await db.product.findUniqueOrThrow({ where: { id: racedId } })).status).toBe('ACTIVE');
      expect(await db.greenEvaluation.count({ where: { productId: racedId } })).toBe(1);
    });
  });

  // ------------------------------------------------------------------ Ảnh sản phẩm tải lên từ máy
  describe('UC-11 — ảnh sản phẩm tải lên từ máy (công khai)', () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]);
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(16, 3)]);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
    let uploadedUrl = '';

    const upload = (token?: string) => api('post', '/seller/product-images', token);
    const fetchImage = (path: string) =>
      api('get', path)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        });

    it('Seller tải ảnh → nhận url /api/product-images/:id; ai cũng xem được, cache lâu dài, nhúng được từ frontend', async () => {
      await upload().attach('image', png, 'a.png').expect(401);
      await upload(customer).attach('image', png, 'a.png').expect(403);

      const res = await upload(seller).attach('image', png, 'anh-san-pham.jpg').expect(201);
      const id = res.body.data.id as string;
      uploadedUrl = res.body.data.url as string;
      expect(res.body.data).toEqual({ id, url: `/api/product-images/${id}`, mime: 'image/png', byteSize: png.length });

      const image = await fetchImage(`/product-images/${id}`)
        .expect('Content-Type', /image\/png/)
        .expect('Cache-Control', /immutable/)
        .expect('Cross-Origin-Resource-Policy', 'cross-origin')
        .expect('X-Content-Type-Options', 'nosniff')
        .expect(200);
      expect(image.body).toEqual(png);
      await api('get', `/product-images/${randomUUID()}`).expect(404);

      const other = await upload(seller).attach('image', webp, 'b.webp').expect(201);
      expect(other.body.data.mime).toBe('image/webp');
    });

    it('thiếu tệp, PDF, tệp không phải ảnh → 400; quá 5 MiB → 413; không lưu gì', async () => {
      const before = await db.productImageFile.count();
      await upload(seller).expect(400);
      await upload(seller).attach('image', pdf, 'a.pdf').expect(400);
      await upload(seller).attach('image', Buffer.from('không phải ảnh'), 'fake.png').expect(400);
      await upload(seller).attach('image', Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)]), 'large.png').expect(413);
      expect(await db.productImageFile.count()).toBe(before);
    });

    it('dùng url ảnh tải lên khi tạo / sửa sản phẩm; url ảnh tải lên không tồn tại → 400', async () => {
      const created = await api('post', `/seller/shops/${shopId}/products`, seller)
        .send({ name: `Ống hút tre ${run}`, description: 'Ống hút tre.', price: 30000, stock: 50, images: [uploadedUrl, '/shopping/straw.png'] })
        .expect(201);
      expect(created.body.data.imageUrl).toBe(uploadedUrl);

      const missing = `/api/product-images/${randomUUID()}`;
      const res = await api('patch', `/seller/products/${created.body.data.id as string}`, seller)
        .send({ images: [missing] })
        .expect(400);
      expect(res.body.message).toContain('tải lại ảnh');
      const own = (await api('get', `/seller/products/${created.body.data.id as string}`, seller).expect(200)).body.data;
      expect(own.product.images.map((row: { imageUrl: string }) => row.imageUrl)).toEqual([uploadedUrl, '/shopping/straw.png']);
    });
  });

  // ------------------------------------------------------------------ Ràng buộc tham chiếu
  describe('Ràng buộc tham chiếu (UC-10, UC-20)', () => {
    it('không xóa danh mục đang có sản phẩm / còn danh mục con; không xóa loại chứng nhận đang dùng', async () => {
      const blocked = await api('delete', `/categories/${childCategoryId}`, admin).expect(409);
      expect(blocked.body.message).toContain('sản phẩm');
      await api('delete', `/categories/${parentCategoryId}`, admin).expect(409);
      await api('delete', `/certifications/${certificationTypeId}`, staff).expect(409);

      await api('patch', `/certifications/${certificationTypeId}`, staff).send({ isActive: false }).expect(200);
      await api('post', `/seller/products/${productId}/certifications`, seller)
        .send({
          certificationId: certificationTypeId,
          certificateNumber: `FSC-${RUN}-2`,
          issuedAt: dateOnly(-1),
          expiresAt: dateOnly(365),
          documentUrl: 'https://example.com/fsc-2.pdf',
        })
        .expect(400);
    });
  });
});
