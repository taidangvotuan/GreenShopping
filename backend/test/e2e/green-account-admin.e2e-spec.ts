/**
 * E2E cho các API thêm trong nước rút: sổ địa chỉ (UC-03), ưu đãi công khai (UC-18), quy tắc Green Coins (UC-08),
 * báo cáo (UC-14) và bảng bao bì/hệ số carbon. Chạy trên DB test riêng (npm run test:e2e:db).
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { setupApp } from '../../src/common/config/app-setup';
import { hashPassword } from '../../src/common/utils/password.util';
import { DEFAULT_POINT_RULE } from '../../src/modules/green-coins/points/green-point-rules.service';
import { PrismaService } from '../../src/prisma/prisma.service';

process.env.NODE_ENV = 'test';

describe('Sổ địa chỉ, ưu đãi, Green Coins và báo cáo (e2e)', () => {
  let app: INestApplication<App>;
  let db: PrismaService;
  const run = randomUUID().slice(0, 12);
  const userIds: string[] = [];
  const password = 'GreenShop@2026';
  let admin: string;
  let staff: string;
  let customer: string;
  let seller: string;

  function api(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, token?: string) {
    const call = request(app.getHttpServer())[method](`/api${path}`);
    return token ? call.set('Authorization', `Bearer ${token}`) : call;
  }

  async function createUser(role: string) {
    const entry = await db.role.upsert({ where: { name: role }, update: {}, create: { name: role } });
    const email = `green.${run}.${userIds.length}@test.greenshopping.vn`;
    const user = await db.user.create({
      data: {
        email,
        fullName: `E2E ${role}`,
        passwordHash: await hashPassword(password),
        roles: { create: { roleId: entry.id } },
        greenPointAccount: { create: { balance: 0n } },
      },
    });
    userIds.push(user.id);
    const login = await api('post', '/auth/login').send({ identifier: email, password }).expect(200);
    return login.body.data.access_token as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get(PrismaService);
    admin = await createUser('ADMIN');
    staff = await createUser('STAFF');
    customer = await createUser('CUSTOMER');
    seller = await createUser('SELLER');
  });

  afterAll(async () => {
    try {
      if (!db || !userIds.length) return;
      await db.address.deleteMany({ where: { userId: { in: userIds } } });
      await db.greenPointRule.updateMany({ where: { updatedById: { in: userIds } }, data: { updatedById: null } });
      await db.auditLog.deleteMany({
        where: { OR: [{ entityId: { in: userIds } }, { actorUserId: { in: userIds } }] },
      });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await app?.close();
    }
  });

  it('UC-03: thêm/sửa/xóa địa chỉ, luôn có đúng một địa chỉ mặc định, checkout đọc lại được', async () => {
    const address = {
      recipientName: 'Người nhận',
      phone: '0901234567',
      province: 'TP Hồ Chí Minh',
      ward: 'Phường Bến Thành',
      addressLine: '01 Lê Lợi',
    };
    await api('get', '/addresses').expect(401);
    await api('get', '/addresses', seller).expect(403);
    await api('post', '/addresses', customer).send({ ...address, phone: '123' }).expect(400);
    const first = (await api('post', '/addresses', customer).send(address).expect(201)).body.data;
    expect(first.isDefault).toBe(true);
    const second = (
      await api('post', '/addresses', customer).send({ ...address, addressLine: '02 Nguyễn Huệ' }).expect(201)
    ).body.data;
    expect(second.isDefault).toBe(false);
    await api('patch', `/addresses/${second.id}/default`, customer).expect(200);
    const list = (await api('get', '/addresses', customer).expect(200)).body.data as { id: string; isDefault: boolean }[];
    expect(list.map(({ id, isDefault }) => [id, isDefault])).toEqual([
      [second.id, true],
      [first.id, false],
    ]);
    const checkoutAddresses = (await api('get', '/checkout/addresses', customer).expect(200)).body.data;
    expect(checkoutAddresses[0].id).toBe(second.id);
    await api('patch', `/addresses/${first.id}`, customer).send({ ward: 'Phường Sài Gòn' }).expect(200);
    await api('delete', `/addresses/${second.id}`, customer).expect(200);
    const remaining = (await api('get', '/addresses', customer).expect(200)).body.data;
    expect(remaining).toEqual([expect.objectContaining({ id: first.id, isDefault: true, ward: 'Phường Sài Gòn' })]);
    const otherCustomer = await createUser('CUSTOMER');
    await api('delete', `/addresses/${first.id}`, otherCustomer).expect(404);
  });

  it('UC-03: đổi mật khẩu cần mật khẩu hiện tại đúng, đăng nhập lại được bằng mật khẩu mới', async () => {
    const token = await createUser('CUSTOMER');
    const email = `green.${run}.${userIds.length - 1}@test.greenshopping.vn`;
    const newPassword = 'GreenShop@2027';
    await api('patch', '/users/me/password', token)
      .send({ currentPassword: 'Sai@20260', newPassword, confirmPassword: newPassword })
      .expect(400);
    await api('patch', '/users/me/password', token)
      .send({ currentPassword: password, newPassword: 'yeu', confirmPassword: 'yeu' })
      .expect(400);
    await api('patch', '/users/me/password', token)
      .send({ currentPassword: password, newPassword, confirmPassword: newPassword })
      .expect(200);
    await api('post', '/auth/login').send({ identifier: email, password }).expect(401);
    await api('post', '/auth/login').send({ identifier: email, password: newPassword }).expect(200);
  });

  it('UC-18: khách chưa đăng nhập xem được ưu đãi đang hiệu lực; trang quản lý vẫn chỉ cho Admin', async () => {
    const list = await api('get', '/promotions').expect(200);
    expect(Array.isArray(list.body.data)).toBe(true);
    await api('get', '/promotions/manage').expect(401);
    await api('get', '/promotions/manage', customer).expect(403);
  });

  it('bao bì và quy tắc tích điểm công khai; chỉ Admin công bố được phiên bản mới', async () => {
    const options = (await api('get', '/packaging-options').expect(200)).body.data;
    expect(options).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'RECYCLED_PAPER', isEco: true })]),
    );
    const factors = (await api('get', '/carbon/factors').expect(200)).body.data;
    expect(factors).toMatchObject({ version: expect.any(String), formula: expect.stringContaining('EF_mode') });
    expect(factors.shippingModes.map((mode: { method: string }) => mode.method)).toEqual(['STANDARD', 'GREEN']);
    const active = (await api('get', '/green-points/rules/active').expect(200)).body.data;
    expect(active).toMatchObject({ ...DEFAULT_POINT_RULE, pointValue: 100 });

    await api('put', '/green-points/rules', staff).send({ ...DEFAULT_POINT_RULE }).expect(403);
    await api('put', '/green-points/rules', admin)
      .send({ vndPerPoint: 10_000, greenMultiplierPct: 600, ecoPackagingBonus: 5 })
      .expect(400);
    const published = (
      await api('put', '/green-points/rules', admin).send({ ...DEFAULT_POINT_RULE, ecoPackagingBonus: 8 }).expect(200)
    ).body.data;
    expect(published).toMatchObject({ version: active.version + 1, ecoPackagingBonus: 8, isActive: true });
    // Trả lại giá trị mặc định (phiên bản mới) để các bộ E2E khác tính điểm theo quy tắc mặc định.
    await api('put', '/green-points/rules', admin).send({ ...DEFAULT_POINT_RULE }).expect(200);
    const history = (await api('get', '/green-points/rules', staff).expect(200)).body.data;
    expect(history[0]).toMatchObject({ ...DEFAULT_POINT_RULE, isActive: true });
    expect(history.filter((rule: { isActive: boolean }) => rule.isActive)).toHaveLength(1);
    await api('get', '/green-points/summary', customer).expect(403);
    const summary = (await api('get', '/green-points/summary', admin).expect(200)).body.data;
    expect(summary).toHaveProperty('totals.EARN');
    expect(typeof summary.outstandingBalance).toBe('string');
    const mine = (await api('get', '/me/green-points', customer).expect(200)).body.data;
    expect(mine).toMatchObject({ balance: '0', total: 0, items: [] });
  });

  it('UC-14: báo cáo tổng quan cho Admin/Staff, khách bị từ chối', async () => {
    await api('get', '/reports/overview', customer).expect(403);
    const report = (await api('get', '/reports/overview?days=7', admin).expect(200)).body.data;
    expect(report.daily).toHaveLength(7);
    expect(report).toHaveProperty('co2e.savedGrams');
    expect(report).toHaveProperty('points.issued');
    await api('get', '/reports/overview', staff).expect(200);
  });
});
