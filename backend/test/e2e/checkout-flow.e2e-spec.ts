import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { jest } from '@jest/globals';
import { InternalServerErrorException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { setupApp } from '../../src/common/config/app-setup';
import { DomainEvent, type SubOrderCancelledEvent } from '../../src/common/events/domain-events';
import { hashPassword } from '../../src/common/utils/password.util';
import { allocateSpentPoints } from '../../src/modules/green-coins/points/green-point-rules.service';
import { AhamoveStatusScheduler } from '../../src/modules/shipment-carbon/shipments/ahamove-status.scheduler';
import { VnpaySandboxAdapter } from '../../src/modules/payment-refund/payments/vnpay-sandbox.adapter';
import {
  AhamoveStagingAdapter,
  AhamoveStagingError,
} from '../../src/modules/shipment-carbon/shipments/providers/ahamove-staging.adapter';
import { PrismaService } from '../../src/prisma/prisma.service';
import { captureCodes, registerVerified } from '../register-verified';

process.env.NODE_ENV = 'test';

describe('Giỏ hàng, thanh toán và vận chuyển (e2e)', () => {
  let app: INestApplication<App>;
  let db: PrismaService;
  const adapter = {
    enabled: false,
    createOrder: jest.fn<AhamoveStagingAdapter['createOrder']>(),
    findOrderByTrackingNumber: jest.fn<AhamoveStagingAdapter['findOrderByTrackingNumber']>(),
    getOrderEvent: jest.fn<AhamoveStagingAdapter['getOrderEvent']>(),
  };
  const vnpayTmnCode = 'DEMO2E2E';
  const vnpaySecret = 'local-vnpay-e2e-signing-key';
  const vnpayReturnUrl = 'http://localhost:3001/api/payments/vnpay/return';
  const frontendUrl = 'http://localhost:3000';
  const vnpay = new VnpaySandboxAdapter(new ConfigService({
    NODE_ENV: 'test',
    VNPAY_SANDBOX_ENABLED: true,
    VNPAY_SANDBOX_TMN_CODE: vnpayTmnCode,
    VNPAY_SANDBOX_HASH_SECRET: vnpaySecret,
    VNPAY_SANDBOX_RETURN_URL: vnpayReturnUrl,
    FRONTEND_URL: frontendUrl,
  }));
  const run = randomUUID().slice(0, 12);
  const userIds: string[] = [];
  const shopIds: string[] = [];
  const address = {
    recipientName: 'Người nhận E2E',
    phone: '0901234567',
    province: 'TP Hồ Chí Minh',
    ward: 'Phường Bến Thành',
    addressLine: '01 Lê Lợi',
  };
  const password = 'GreenShop@2026';
  const voucherCode = `E2E-${run.toUpperCase()}`;
  const newCustomerCode = `${voucherCode}-NEW`;
  const referralVoucherCode = `${voucherCode}-INVITE`;
  const limitedCode = `${voucherCode}-ONCE`;
  const greenCode = `${voucherCode}-GREEN`;
  const editedGreenCode = `${greenCode}-EDIT`;
  const greenCertificationId = randomUUID();
  const voucher = {
    code: voucherCode,
    name: 'Ưu đãi kiểm thử',
    type: 'FIXED',
    value: 50_000,
    minSubtotal: 500_000,
    startsAt: new Date(Date.now() - 3_600_000).toISOString(),
    endsAt: new Date(Date.now() + 3_600_000).toISOString(),
    active: true,
  };
  let admin: string;
  let staff: string;
  let seller: string;
  let sellerId: string;
  /** SELLER không sở hữu shop nào trong đơn: gọi API của CUSTOMER → 403 (sai vai trò). */
  let outsider: string;
  /** CUSTOMER khác: đúng vai trò nhưng không sở hữu đơn → 404 (sai chủ sở hữu). */
  let otherCustomer: string;
  let primaryProduct: string;
  let secondaryProduct: string;

  function api(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, token?: string) {
    const call = request(app.getHttpServer())[method](`/api${path}`);
    return token ? call.set('Authorization', `Bearer ${token}`) : call;
  }

  async function createUser(role: string) {
    const entry = await db.role.upsert({
      where: { name: role },
      update: {},
      create: { name: role },
    });
    const email = `checkout.${run}.${userIds.length}@test.greenshopping.vn`;
    const user = await db.user.create({
      data: {
        email,
        fullName: `E2E ${role}`,
        passwordHash: await hashPassword(password),
        roles: { create: { roleId: entry.id } },
        greenPointAccount: { create: { balance: 500n } },
      },
    });
    userIds.push(user.id);
    const login = await api('post', '/auth/login')
      .send({ identifier: email, password })
      .expect(200);
    return { id: user.id, email, token: login.body.data.access_token as string };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AhamoveStagingAdapter)
      .useValue(adapter)
      .overrideProvider(VnpaySandboxAdapter)
      .useValue(vnpay)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get(PrismaService);
    admin = (await createUser('ADMIN')).token;
    staff = (await createUser('STAFF')).token;
    const owner = await createUser('SELLER');
    seller = owner.token;
    sellerId = owner.id;
    outsider = (await createUser('SELLER')).token;
    otherCustomer = (await createUser('CUSTOMER')).token;
    for (const [name, price, shippingFee] of [
      ['A', 499_999, 20_000],
      ['B', 1, 10_000],
    ] as const) {
      // Shop mặc định PENDING, sản phẩm mặc định DRAFT (ERD) → đặt ACTIVE tường minh để được bán
      const shop = await db.shop.create({
        data: {
          name,
          slug: `e2e-checkout-${run}-${name.toLowerCase()}`,
          status: 'ACTIVE',
          ownerId: owner.id,
          shippingFee,
        },
      });
      shopIds.push(shop.id);
      const product = await db.product.create({
        data: {
          name: `Sản phẩm ${name}`,
          shopId: shop.id,
          price,
          stock: 40,
          weightGrams: name === 'A' ? 5_000 : null,
          description: 'E2E',
          status: 'ACTIVE',
        },
      });
      if (name === 'A') primaryProduct = product.id;
      else secondaryProduct = product.id;
    }
    await api('post', '/promotions', staff).send(voucher).expect(403);
    await api('post', '/promotions', admin).send(voucher).expect(201);
  });

  describe('VNPAY Sandbox', () => {
    const ipn = '/payments/vnpay/ipn';
    const browserReturn = (query: Record<string, string>) =>
      api('get', '/payments/vnpay/return').query(query).expect(302);

    // Khai báo kiểu trả về: gộp Record với thuộc tính viết tay làm TS bỏ mất chữ ký chỉ mục (vnp_TransactionNo...)
    function signedCallback(orderId: string, changes: Record<string, string> = {}): Record<string, string> {
      const fields: Record<string, string> = {
        vnp_TmnCode: vnpayTmnCode,
        vnp_TxnRef: orderId.replaceAll('-', ''),
        vnp_Amount: '51999900',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
        vnp_TransactionNo: String(randomInt(10_000_000_000_000, 99_999_999_999_999)),
        ...changes,
      };
      const query = new URLSearchParams(Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)));
      const hash = createHmac('sha512', vnpaySecret).update(query.toString()).digest('hex');
      return { ...fields, vnp_SecureHash: hash };
    }

    async function placeVnpay() {
      const item = await api('post', '/cart/items', otherCustomer)
        .send({ productId: primaryProduct, quantity: 1 })
        .expect(201);
      const cartItemIds = [item.body.data.id];
      const quote = await api('post', '/checkout/quote', otherCustomer).send({ cartItemIds }).expect(201);
      expect(quote.body.data.paymentMethods).toContain('VNPAY');
      const { body } = await api('post', '/checkout', otherCustomer)
        .send({
          requestId: randomUUID(), address, cartItemIds,
          paymentMethod: 'VNPAY', expectedTotal: 519_999,
        })
        .expect(201);
      return body.data.id as string;
    }

    it('tạo liên kết của chủ đơn; Return sai chữ ký không đổi đơn; IPN hợp lệ xử lý đúng một lần', async () => {
      const orderId = await placeVnpay();
      const urlPath = `/payments/${orderId}/vnpay-url`;
      await api('post', urlPath).expect(401);
      await api('post', urlPath, outsider).expect(403);
      await api('post', `/payments/${orderId}/mock-result`, otherCustomer).send({ outcome: 'SUCCEEDED' }).expect(404);
      const { body } = await api('post', urlPath, otherCustomer).expect(200);
      const paymentUrl = new URL(body.data.url);
      expect(paymentUrl.origin).toBe('https://sandbox.vnpayment.vn');
      expect(paymentUrl.searchParams.get('vnp_ReturnUrl')).toBe(vnpayReturnUrl);
      expect(paymentUrl.searchParams.get('vnp_Amount')).toBe('51999900');
      expect(paymentUrl.searchParams.get('vnp_TxnRef')).toBe(orderId.replaceAll('-', ''));

      const valid = signedCallback(orderId);
      await browserReturn({ ...valid, vnp_Amount: '52000000' }).expect('Location', `${frontendUrl}/orders`);
      expect((await api('get', `/orders/${orderId}`, otherCustomer).expect(200)).body.data)
        .toMatchObject({ status: 'AWAITING_PAYMENT', payment: { method: 'VNPAY', status: 'PENDING' } });
      expect((await api('get', ipn).query({ ...valid, vnp_Amount: '52000000' }).expect(200)).body.RspCode).toBe('97');
      expect((await api('get', ipn).query(signedCallback(orderId, { vnp_Amount: '52000000' })).expect(200)).body.RspCode).toBe('04');
      expect((await api('get', ipn).query(signedCallback(randomUUID())).expect(200)).body.RspCode).toBe('01');
      const callbacks = await Promise.all([
        api('get', ipn).query(valid).expect(200),
        api('get', ipn).query(valid).expect(200),
      ]);
      expect(callbacks.map(({ body }) => body.RspCode).sort()).toEqual(['00', '02']);
      const order = (await api('get', `/orders/${orderId}`, otherCustomer).expect(200)).body.data;
      expect(order).toMatchObject({ status: 'PROCESSING', payment: { method: 'VNPAY', status: 'SUCCEEDED' } });
      expect((await api('get', '/cart', otherCustomer).expect(200)).body.data).toEqual([]);
      const payment = await db.payment.findUniqueOrThrow({
        where: { masterOrderId: orderId },
        include: { events: { orderBy: { id: 'asc' } } },
      });
      expect(payment.vnpayTransactionNo).toBe(valid.vnp_TransactionNo);
      expect(payment.events.map(({ status }) => status)).toEqual(['PENDING', 'SUCCEEDED']);
      await api('post', urlPath, otherCustomer).expect(409);
      // Return đến sau IPN: không ghi nhận lần hai.
      await browserReturn(valid).expect('Location', `${frontendUrl}/checkout/result?order=${orderId}&vnpayReturn=1`);
      expect(await db.paymentEvent.count({ where: { paymentId: payment.id } })).toBe(2);
    });

    it('Return ghi nhận thanh toán thành công và chuyển về trang kết quả khi chưa có IPN (không cần ngrok)', async () => {
      const orderId = await placeVnpay();
      const valid = signedCallback(orderId);
      await browserReturn(valid).expect('Location', `${frontendUrl}/checkout/result?order=${orderId}&vnpayReturn=1`);
      expect((await api('get', `/orders/${orderId}`, otherCustomer).expect(200)).body.data)
        .toMatchObject({ status: 'PROCESSING', payment: { method: 'VNPAY', status: 'SUCCEEDED' } });
      // Tải lại trang Return và IPN đến muộn đều không ghi nhận lần hai.
      await browserReturn(valid).expect('Location', `${frontendUrl}/checkout/result?order=${orderId}&vnpayReturn=1`);
      expect((await api('get', ipn).query(valid).expect(200)).body.RspCode).toBe('02');
      const payment = await db.payment.findUniqueOrThrow({
        where: { masterOrderId: orderId },
        include: { events: { orderBy: { id: 'asc' } } },
      });
      expect(payment.vnpayTransactionNo).toBe(valid.vnp_TransactionNo);
      expect(payment.events.map(({ status }) => status)).toEqual(['PENDING', 'SUCCEEDED']);
    });

    it('IPN hủy đơn hoàn tồn kho và giữ giỏ hàng', async () => {
      const stock = (await db.product.findUniqueOrThrow({ where: { id: primaryProduct } })).stock;
      const orderId = await placeVnpay();
      const cancelled = signedCallback(orderId, {
        vnp_ResponseCode: '24', vnp_TransactionStatus: '02', vnp_TransactionNo: '0',
      });
      expect((await api('get', ipn).query(cancelled).expect(200)).body.RspCode).toBe('00');
      expect((await api('get', ipn).query(cancelled).expect(200)).body.RspCode).toBe('02');
      await browserReturn(cancelled).expect('Location', `${frontendUrl}/checkout/result?order=${orderId}&vnpayReturn=1`);
      expect((await api('get', `/orders/${orderId}`, otherCustomer).expect(200)).body.data)
        .toMatchObject({ status: 'CANCELLED', payment: { status: 'CANCELLED' } });
      expect((await db.product.findUniqueOrThrow({ where: { id: primaryProduct } })).stock).toBe(stock);
      expect((await api('get', '/cart', otherCustomer).expect(200)).body.data)
        .toEqual([expect.objectContaining({ productId: primaryProduct })]);
    });

    describe('GS-06: Admin ghi nhận đã xử lý ca VNPAY xác nhận muộn', () => {
      const resolveLate = (orderId: string, token: string, body: object) =>
        api('post', `/payments/${orderId}/late-vnpay-resolution`, token).send(body);

      // Đơn VNPAY bị hủy / hết hạn giữ lại giỏ: dọn để mỗi lần đặt chỉ có đúng một sản phẩm.
      beforeEach(async () => {
        const items = (await api('get', '/cart', otherCustomer).expect(200)).body.data as { id: string }[];
        for (const item of items) await api('delete', `/cart/items/${item.id}`, otherCustomer).expect(200);
      });

      it('sự kiện sandbox đến sau khi đơn hết hạn → Admin xác nhận, mở lại trang thấy đã xử lý; gửi lại sự kiện không mở lại vụ việc', async () => {
        const reviewer = await createUser('ADMIN');
        const orderId = await placeVnpay();
        // Đơn đã quá hạn thanh toán, kể cả thời gian chờ thông báo của VNPAY.
        await db.payment.update({
          where: { masterOrderId: orderId },
          data: { expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        });
        const late = signedCallback(orderId);
        expect((await api('get', ipn).query(late).expect(200)).body.RspCode).toBe('02');
        await browserReturn(late).expect('Location', `${frontendUrl}/checkout/result?order=${orderId}&vnpayReturn=1`);
        const listed = async () => {
          const { body } = await api('get', '/payments/manage?status=EXPIRED', reviewer.token).expect(200);
          return body.data.items.find((payment: { masterOrderId: string }) => payment.masterOrderId === orderId);
        };
        expect(await listed()).toMatchObject({
          status: 'EXPIRED',
          vnpayTransactionNo: late.vnp_TransactionNo,
          lateResolution: null,
          lateResolvedBy: null,
        });

        const refunded = { result: 'REFUNDED', note: '  Đã hoàn tiền tại cổng VNPAY, mã HT-001  ' };
        await resolveLate(orderId, staff, refunded).expect(403);
        await resolveLate(orderId, otherCustomer, refunded).expect(403);
        await resolveLate(orderId, reviewer.token, { result: 'REFUNDED' }).expect(400);
        await resolveLate(orderId, reviewer.token, { result: 'REFUNDED', note: '   ' }).expect(400);
        await resolveLate(orderId, reviewer.token, { result: 'PAID_AGAIN', note: 'Thử' }).expect(400);
        const saved = (await resolveLate(orderId, reviewer.token, refunded).expect(200)).body.data;
        const closed = {
          status: 'EXPIRED',
          lateResolution: 'REFUNDED',
          lateResolutionNote: 'Đã hoàn tiền tại cổng VNPAY, mã HT-001',
          lateResolvedAt: expect.any(String),
          lateResolvedBy: { id: reviewer.id, fullName: 'E2E ADMIN' },
        };
        expect(saved).toMatchObject(closed);

        // Mở lại trang: vụ việc đã đóng; đơn vẫn hết hạn, không tự giao lại.
        expect(await listed()).toMatchObject(closed);
        expect((await api('get', `/orders/${orderId}`, otherCustomer).expect(200)).body.data)
          .toMatchObject({ status: 'CANCELLED', payment: { status: 'EXPIRED' } });

        // VNPAY gửi lại đúng sự kiện đó: vụ việc không mở lại, không ghi nhật ký lần hai.
        expect((await api('get', ipn).query(late).expect(200)).body.RspCode).toBe('02');
        expect(await listed()).toMatchObject(closed);
        // Bấm lại cùng kết quả → trả bản ghi cũ; đổi kết quả sau khi đã đóng → 409.
        expect((await resolveLate(orderId, reviewer.token, refunded).expect(200)).body.data).toMatchObject(closed);
        await resolveLate(orderId, reviewer.token, { result: 'NOT_CHARGED', note: 'Đổi ý' }).expect(409);
        const audits = (action: string) => db.auditLog.count({ where: { action, entityId: saved.id } });
        expect(await audits('VNPAY_LATE_SUCCESS')).toBe(1);
        expect(await audits('VNPAY_LATE_RESOLVED')).toBe(1);
      });

      it('chỉ ca VNPAY xác nhận muộn mới ghi nhận được: thanh toán thành công bình thường → 409, đơn không tồn tại → 404', async () => {
        const orderId = await placeVnpay();
        expect((await api('get', ipn).query(signedCallback(orderId)).expect(200)).body.RspCode).toBe('00');
        await resolveLate(orderId, admin, { result: 'NOT_CHARGED', note: 'Thử' }).expect(409);
        await resolveLate(randomUUID(), admin, { result: 'NOT_CHARGED', note: 'Thử' }).expect(404);
      });
    });
  });

  afterAll(async () => {
    try {
      if (!db || !userIds.length) return;
      const orders = { userId: { in: userIds } };
      const subOrders = { masterOrder: orders };
      await db.promotionRedemption.deleteMany({ where: orders });
      await db.referral.deleteMany({ where: { inviteeId: { in: userIds } } });
      // Bảng lõi xanh tham chiếu đơn hàng (RESTRICT) → xóa trước đơn con/đơn tổng.
      await db.greenPointTransaction.deleteMany({
        where: { OR: [{ masterOrder: orders }, { subOrder: subOrders }] },
      });
      await db.refund.deleteMany({ where: { subOrder: subOrders } });
      await db.carbonMetric.deleteMany({ where: { subOrder: subOrders } });
      await db.paymentEvent.deleteMany({ where: { payment: { masterOrder: orders } } });
      await db.payment.deleteMany({ where: { masterOrder: orders } });
      await db.orderStatusEvent.deleteMany({ where: { subOrder: subOrders } });
      await db.shipment.deleteMany({ where: { subOrder: subOrders } });
      await db.orderItem.deleteMany({ where: { subOrder: subOrders } });
      await db.subOrder.deleteMany({ where: subOrders });
      await db.masterOrder.deleteMany({ where: orders });
      await db.cart.deleteMany({ where: orders });
      await db.product.deleteMany({ where: { shopId: { in: shopIds } } });
      await db.certification.deleteMany({ where: { id: greenCertificationId } });
      await db.shop.deleteMany({ where: { id: { in: shopIds } } });
      await db.promotion.deleteMany({
        where: { code: { in: [voucherCode, newCustomerCode, referralVoucherCode, limitedCode, greenCode, editedGreenCode, `${voucherCode}-BELL`] } },
      });
      await db.auditLog.deleteMany({
        where: { OR: [{ entityId: { in: userIds } }, { actorUserId: { in: userIds } }] },
      });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await app?.close();
    }
  });

  it('từ chối voucher ở 499.999đ và kết hợp điểm ở 500.000đ trước phí giao', async () => {
    const buyer = await createUser('CUSTOMER');
    const first = await api('post', '/cart/items', buyer.token)
      .send({ productId: primaryProduct, quantity: 1 })
      .expect(201);
    const ids = [first.body.data.id];
    const low = await api('post', '/checkout/quote', buyer.token)
      .send({ cartItemIds: ids, voucherCode })
      .expect(201);
    expect(low.body.data).toMatchObject({
      subtotal: 499_999,
      shippingFee: 20_000,
      voucherDiscount: 0,
      voucherCode: null,
    });
    expect(low.body.data.promotionError).toMatch(/500.000.*thiếu 1/);
    const second = await api('post', '/cart/items', buyer.token)
      .send({ productId: secondaryProduct, quantity: 1 })
      .expect(201);
    ids.push(second.body.data.id);
    const input = { cartItemIds: ids, voucherCode, points: 15 };
    const valid = await api('post', '/checkout/quote', buyer.token).send(input).expect(201);
    expect(valid.body.data).toMatchObject({
      subtotal: 500_000,
      shippingFee: 30_000,
      voucherDiscount: 50_000,
      pointDiscount: 1_500,
      grandTotal: 478_500,
      promotionError: null,
      pointsError: null,
    });
    expect(
      valid.body.data.shops.reduce(
        (sum: number, shop: { grandTotal: number }) => sum + shop.grandTotal,
        0,
      ),
    ).toBe(478_500);
    const invalid = { ...input, voucherCode: [voucherCode, 'OTHER'] };
    await api('post', '/checkout/quote', buyer.token).send(invalid).expect(400);
    await api('post', '/promotions', buyer.token).send(voucher).expect(403);
  });

  describe('UC-18: voucher theo Green Score công khai', () => {
    const rule = { ...voucher, code: greenCode, minSubtotal: 0, minGreenScore: 80.25, perUserLimit: 1 };
    const day = 86_400_000;
    const validUntil = new Date(Date.now() + 30 * day);
    const hiddenScore = {
      maxGreenScore: null, voucherCode: null, voucherDiscount: 0, promotionError: expect.stringMatching(/Green Score/i),
    };
    const quote = async (token: string, input: object) =>
      (await api('post', '/checkout/quote', token).send(input).expect(201)).body.data;
    const greenProduct = () =>
      db.product.create({
        data: {
          name: 'Túi vải E2E', shopId: shopIds[1], description: 'UC-18', price: 100_000, stock: 3,
          status: 'ACTIVE', greenScore: 80.25, greenEvaluationStatus: 'PUBLISHED',
          certifications: {
            create: {
              certificationId: greenCertificationId, certificateNumber: randomUUID(),
                documentUrl: 'https://example.com/uc18-certificate.pdf',
              verificationStatus: 'APPROVED', issuedAt: new Date(Date.now() - 30 * day), expiresAt: validUntil,
            },
          },
        },
      });

    beforeAll(async () => {
      await db.certification.create({ data: { id: greenCertificationId, name: greenCode, issuer: 'E2E' } });
      await api('post', '/promotions', admin).send(rule).expect(201);
    });

    it('Admin đặt, sửa và gỡ ngưỡng, phân biệt ngưỡng 0 với không yêu cầu điểm', async () => {
      const edit = { ...rule, code: editedGreenCode, minGreenScore: 100 };
      for (const minGreenScore of [-1, 100.01, 80.255, 1e-7, '80']) {
        await api('post', '/promotions', admin).send({ ...edit, minGreenScore }).expect(400);
      }
      const created = await api('post', '/promotions', admin).send(edit).expect(201);
      const path = `/promotions/${created.body.data.id}`;
      const input = { buyNow: { productId: primaryProduct, quantity: 1 }, voucherCode: edit.code };
      const previousClient = await api('put', path, admin)
        .send({ ...voucher, code: edit.code, minSubtotal: 0 })
        .expect(200);
      expect(previousClient.body.data.minGreenScore).toBe('100');
      await api('put', path, admin).send({ ...edit, minGreenScore: 0 }).expect(200);
      expect(await quote(otherCustomer, input)).toMatchObject(hiddenScore);
      await api('put', path, admin).send({ ...edit, minGreenScore: null }).expect(200);
      expect(await quote(otherCustomer, input)).toMatchObject({ voucherCode: edit.code, promotionError: null });
      const offers = (await api('get', '/promotions').expect(200)).body.data;
      expect(offers).toContainEqual(expect.objectContaining({ code: greenCode, minGreenScore: '80.25' }));
      expect(offers).toContainEqual(expect.objectContaining({ code: edit.code, minGreenScore: null }));
    });

    it('Mua ngay so điểm chính xác tới 0,01 và bỏ qua điểm chưa công bố hoặc chứng nhận chờ duyệt', async () => {
      const { id } = await greenProduct();
      const input = { buyNow: { productId: id, quantity: 1 }, voucherCode: greenCode };
      await db.product.update({ where: { id }, data: { greenScore: 80.24 } });
      expect(await quote(otherCustomer, input)).toMatchObject({ ...hiddenScore, maxGreenScore: 80.24 });
      await db.product.update({ where: { id }, data: { greenScore: 100, greenEvaluationStatus: 'INCOMPLETE' } });
      expect(await quote(otherCustomer, input)).toMatchObject(hiddenScore);
      await db.product.update({ where: { id }, data: { greenEvaluationStatus: 'PUBLISHED' } });
      await db.productCertification.updateMany({ where: { productId: id }, data: { currentVersion: null } });
      expect(await quote(otherCustomer, input)).toMatchObject(hiddenScore);
      await db.productCertification.updateMany({
        where: { productId: id }, data: { currentVersion: true, verificationStatus: 'PENDING' },
      });
      expect(await quote(otherCustomer, input)).toMatchObject(hiddenScore);
    });

    it('chỉ xét dòng giỏ đã chọn, một sản phẩm bằng ngưỡng đủ cho đơn nhiều shop', async () => {
      const { token } = await createUser('CUSTOMER');
      const { id } = await greenProduct();
      const cartItemIds: string[] = [];
      for (const productId of [primaryProduct, id]) {
        const item = await api('post', '/cart/items', token).send({ productId, quantity: 1 }).expect(201);
        cartItemIds.push(item.body.data.id);
      }
      expect(await quote(token, { cartItemIds: [cartItemIds[0]], voucherCode: greenCode })).toMatchObject(hiddenScore);
      expect((await quote(token, { cartItemIds })).maxGreenScore).toBe(80.25);
      expect(await quote(token, { cartItemIds, voucherCode: greenCode })).toMatchObject({
        maxGreenScore: 80.25, voucherCode: greenCode, voucherDiscount: 50_000, promotionError: null,
      });
    });

    it('chứng nhận hết hạn sau báo giá không mất kho hoặc lượt, khi đủ điều kiện vẫn giới hạn theo tài khoản', async () => {
      const buyer = await createUser('CUSTOMER');
      const product = await greenProduct();
      const input = { buyNow: { productId: product.id, quantity: 1 }, voucherCode: greenCode };
      const { grandTotal } = await quote(buyer.token, input);
      expect(grandTotal).toBe(60_000);
      const place = () => api('post', '/checkout', buyer.token).send({
        ...input, requestId: randomUUID(), address, paymentMethod: 'COD', expectedTotal: grandTotal,
      });
      const changeExpiry = (expiresAt: Date) =>
        db.productCertification.updateMany({ where: { productId: product.id }, data: { expiresAt } });
      await changeExpiry(new Date(Date.now() - day));
      const rejected = await place().expect(400);
      expect(rejected.body.message).toMatch(/Green Score/i);
      expect(await quote(buyer.token, input)).toMatchObject(hiddenScore);
      expect(await db.product.findUniqueOrThrow({ where: { id: product.id } })).toMatchObject({ stock: product.stock });
      const where = { userId: buyer.id };
      expect(await db.masterOrder.count({ where })).toBe(0);
      expect(await db.promotionRedemption.count({ where })).toBe(0);
      await changeExpiry(validUntil);
      await place().expect(201);
      expect((await quote(buyer.token, input)).promotionError).toMatch(/lượt/i);
      await place().expect(400);
      expect(await db.promotionRedemption.count({ where })).toBe(1);
    });
  });

  describe('Voucher theo tài khoản và lời mời', () => {
    beforeAll(async () => {
      for (const rule of [
        // Đặt giới hạn 2 để chứng minh chính điều kiện khách mới chặn đơn thứ hai.
        { code: newCustomerCode, eligibility: 'NEW_CUSTOMER', perUserLimit: 2 },
        { code: referralVoucherCode, eligibility: 'REFERRER', minReferrals: 1, perUserLimit: 1 },
        { code: limitedCode, eligibility: 'ALL', perUserLimit: 1 },
      ]) {
        await api('post', '/promotions', admin).send({ ...voucher, minSubtotal: 0, ...rule }).expect(201);
      }
    });

    const quote = async (token: string, code: string) => {
      const { body } = await api('post', '/checkout/quote', token)
        .send({ buyNow: { productId: primaryProduct, quantity: 1 }, voucherCode: code })
        .expect(201);
      return body.data;
    };
    const place = (token: string, code: string, paymentMethod = 'COD') =>
      api('post', '/checkout', token).send({
        buyNow: { productId: primaryProduct, quantity: 1 },
        address,
        requestId: randomUUID(),
        paymentMethod,
        voucherCode: code,
        expectedTotal: 469_999,
      });
    const redemption = (masterOrderId: string) =>
      db.promotionRedemption.findUniqueOrThrow({ where: { masterOrderId } });
    const personalized = async (token: string, code: string) => {
      const { body } = await api('get', '/promotions/me', token).expect(200);
      return body.data.find((offer: { code: string }) => offer.code === code);
    };

    it('hai đơn đầu tiên đồng thời chỉ dùng được một mã khách mới, hủy toàn bộ thì dùng lại được', async () => {
      const buyer = await createUser('CUSTOMER');
      const offers = (await api('get', '/promotions').expect(200)).body.data;
      expect(offers).toContainEqual(expect.objectContaining({
        code: newCustomerCode, eligibility: 'NEW_CUSTOMER', perUserLimit: 2,
      }));
      await api('get', '/promotions/me').expect(401);
      expect(await personalized(buyer.token, newCustomerCode)).toMatchObject({
        eligible: true, usedCount: 0, eligibilityError: null,
      });
      expect(await quote(buyer.token, newCustomerCode)).toMatchObject({
        voucherDiscount: 50_000, grandTotal: 469_999, promotionError: null,
      });

      const attempts = await Promise.all([place(buyer.token, newCustomerCode), place(buyer.token, newCustomerCode)]);
      expect(attempts.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 400]);
      const orderId = attempts.find(({ status }) => status === 201)!.body.data.id as string;
      expect(await db.masterOrder.count({ where: { userId: buyer.id } })).toBe(1);
      expect(await redemption(orderId)).toMatchObject({ userId: buyer.id, status: 'APPLIED' });
      const rejected = await quote(buyer.token, newCustomerCode);
      expect(rejected.promotionError).toMatch(/chưa có đơn hàng|khách mới/i);
      expect(await personalized(buyer.token, newCustomerCode)).toMatchObject({
        eligible: false, usedCount: 1, eligibilityError: rejected.promotionError,
      });
      await api('post', `/orders/${orderId}/cancel`, buyer.token).send({ reason: 'Đặt nhầm' }).expect(200);
      expect(await redemption(orderId)).toMatchObject({ status: 'RELEASED', releasedAt: expect.any(Date) });
      expect(await personalized(buyer.token, newCustomerCode)).toMatchObject({ eligible: true, usedCount: 0 });
      await place(buyer.token, newCustomerCode).expect(201);
    });

    it('đơn chờ thanh toán không dùng mã vẫn chặn voucher khách mới cho tới khi hết hạn', async () => {
      const { token } = await createUser('CUSTOMER');
      const { body } = await api('post', '/checkout', token)
        .send({
          buyNow: { productId: primaryProduct, quantity: 1 },
          address,
          requestId: randomUUID(),
          paymentMethod: 'MOCK',
          expectedTotal: 519_999,
        })
        .expect(201);
      expect(await personalized(token, newCustomerCode)).toMatchObject({ eligible: false, usedCount: 0 });
      expect((await quote(token, newCustomerCode)).promotionError).toMatch(/chưa có đơn hàng/);
      await place(token, newCustomerCode).expect(400);

      await db.payment.update({
        where: { masterOrderId: body.data.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect(await personalized(token, newCustomerCode)).toMatchObject({ eligible: true, usedCount: 0 });
      await place(token, newCustomerCode).expect(201);
    });

    it('hủy một phần vẫn tính lượt của người đặt cho đến khi hủy đơn con cuối cùng', async () => {
      const buyer = await createUser('CUSTOMER');
      for (const productId of [primaryProduct, secondaryProduct]) {
        await api('post', '/cart/items', buyer.token).send({ productId, quantity: 1 }).expect(201);
      }
      const { body } = await api('post', '/checkout', buyer.token)
        .send({ voucherCode: limitedCode, requestId: randomUUID(), address, expectedTotal: 480_000, paymentMethod: 'COD' })
        .expect(201);
      const id = body.data.id as string;
      const [first, second] = await db.subOrder.findMany({ where: { masterOrderId: id } });
      await api('post', `/orders/${id}/sub-orders/${first.id}/cancel`, buyer.token)
        .send({ reason: 'Đặt nhầm' }).expect(200);
      expect((await redemption(id)).status).toBe('APPLIED');
      expect((await quote(buyer.token, limitedCode)).promotionError).toMatch(/lượt/i);
      await place(buyer.token, limitedCode).expect(400);
      expect(await personalized(otherCustomer, limitedCode)).toMatchObject({ eligible: true, usedCount: 0 });
      await api('patch', `/shipments/${second.id}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'CANCELLED', note: 'Hết hàng' }).expect(200);
      expect((await redemption(id)).status).toBe('RELEASED');
      await place(buyer.token, limitedCode).expect(201);
    });

    it.each(['FAILED', 'EXPIRED', 'CANCELLED'] as const)('trả lượt khi thanh toán online %s', async (outcome) => {
      const buyer = await createUser('CUSTOMER');
      const { body } = await place(buyer.token, limitedCode, 'MOCK').expect(201);
      const id = body.data.id as string;
      expect((await redemption(id)).status).toBe('APPLIED');
      await place(buyer.token, limitedCode).expect(400);
      if (outcome === 'EXPIRED') {
        await db.payment.update({ where: { masterOrderId: id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      } else {
        await api('post', `/payments/${id}/mock-result`, buyer.token).send({ outcome }).expect(201);
      }
      expect((await quote(buyer.token, limitedCode)).promotionError).toBeNull();
      expect((await redemption(id)).status).toBe('RELEASED');
      expect((await db.payment.findUniqueOrThrow({ where: { masterOrderId: id } })).status).toBe(outcome);
    });

    it('lời mời chỉ hợp lệ sau lần giao thành công đầu tiên, kể cả khi đơn không được cộng điểm', async () => {
      const inviter = await createUser('CUSTOMER');
      const invitations = async () => (await api('get', '/users/me/referrals', inviter.token).expect(200)).body.data;
      const { referralCode } = await invitations();
      expect(referralCode).toMatch(/^[\da-f]{12}$/i);
      const registration = {
        email: `invited.${run}@test.greenshopping.vn`,
        phone: `09${randomInt(10_000_000, 100_000_000)}`,
        fullName: 'Người được mời',
        dateOfBirth: '2000-01-31',
        address: address.addressLine,
        password,
        confirmPassword: password,
        referralCode,
      };
      await api('post', '/auth/register').send({ ...registration, email: inviter.email }).expect(400);
      await api('post', '/auth/register').send({ ...registration, referralCode: randomUUID().slice(-12) }).expect(400);
      expect(await db.user.findUnique({ where: { email: registration.email } })).toBeNull();
      const registered = await registerVerified(app, captureCodes(app), {
        ...registration,
        referralCode: ` ${referralCode.toLowerCase()} `,
      });
      expect(registered.status).toBe(201);
      const inviteeId = registered.body.data.userId as string;
      userIds.push(inviteeId);
      expect(await invitations()).toMatchObject({
        qualifiedCount: 0, items: [{ inviteeName: registration.fullName, status: 'PENDING', qualifiedAt: null }],
      });
      expect((await quote(inviter.token, referralVoucherCode)).promotionError).toMatch(/mời.*1/i);
      await place(inviter.token, referralVoucherCode).expect(400);

      const login = await api('post', '/auth/login').send({ identifier: registration.email, password }).expect(200);
      const placed = await api('post', '/checkout', login.body.data.access_token)
        .send({
          buyNow: { productId: secondaryProduct, quantity: 1 },
          address, requestId: randomUUID(), expectedTotal: 10_001, paymentMethod: 'COD',
        }).expect(201);
      const order = await db.subOrder.findFirstOrThrow({ where: { masterOrderId: placed.body.data.id } });
      expect((await invitations()).qualifiedCount).toBe(0);
      for (const [expectedStatus, status, token] of [
        ['PROCESSING', 'READY', seller],
        ['READY', 'IN_TRANSIT', staff],
        ['IN_TRANSIT', 'OUT_FOR_DELIVERY', staff],
        ['OUT_FOR_DELIVERY', 'DELIVERED', staff],
      ]) {
        await api('patch', `/shipments/${order.id}/status`, token).send({ expectedStatus, status }).expect(200);
      }
      expect(await db.greenPointTransaction.count({ where: { subOrderId: order.id, type: 'EARN' } })).toBe(0);
      expect(await db.referral.findUniqueOrThrow({ where: { inviteeId } })).toMatchObject({
        inviterId: inviter.id, status: 'QUALIFIED', qualifiedAt: expect.any(Date),
      });
      expect(await invitations()).toMatchObject({ qualifiedCount: 1, items: [{ status: 'QUALIFIED' }] });
      expect(await personalized(inviter.token, referralVoucherCode)).toMatchObject({ eligible: true, usedCount: 0 });
      await place(inviter.token, referralVoucherCode).expect(201);
    });
  });

  it.each(['FAILED', 'EXPIRED', 'CANCELLED'] as const)(
    'ghi nhận %s, hoàn tồn kho và điểm đúng một lần',
    async (outcome) => {
      const buyer = await createUser('CUSTOMER');
      const item = await api('post', '/cart/items', buyer.token)
        .send({ productId: primaryProduct, quantity: 1 })
        .expect(201);
      const cartItemIds = [item.body.data.id];
      const stock = (await db.product.findUniqueOrThrow({ where: { id: primaryProduct } })).stock;
      const input = {
        cartItemIds,
        points: 10,
        paymentMethod: 'MOCK',
        requestId: randomUUID(),
        expectedTotal: 518_999,
        address,
      };
      const [placed, repeated] = await Promise.all([
        api('post', '/checkout', buyer.token).send(input).expect(201),
        api('post', '/checkout', buyer.token).send(input).expect(201),
      ]);
      const id = placed.body.data.id as string;
      expect(repeated.body.data.id).toBe(id);
      const pending = await db.payment.findUniqueOrThrow({ where: { masterOrderId: id } });
      expect(pending.expiresAt!.getTime() - pending.createdAt.getTime()).toBeCloseTo(900_000, -3);
      expect((await db.product.findUniqueOrThrow({ where: { id: primaryProduct } })).stock).toBe(
        stock - 1,
      );
      if (outcome === 'EXPIRED') {
        await db.payment.update({
          where: { id: pending.id },
          data: { expiresAt: new Date(Date.now() - 1_000) },
        });
      }
      const result = await api('post', `/payments/${id}/mock-result`, buyer.token)
        .send({ outcome: outcome === 'EXPIRED' ? 'SUCCEEDED' : outcome })
        .expect(201);
      expect(result.body.data.status).toBe(outcome);
      const duplicate = await api('post', `/payments/${id}/mock-result`, buyer.token)
        .send({ outcome: 'SUCCEEDED' })
        .expect(201);
      expect(duplicate.body.data.status).toBe(outcome);
      const events = await db.paymentEvent.findMany({
        where: { paymentId: pending.id },
        orderBy: { id: 'asc' },
      });
      expect(events.map((event) => event.status)).toEqual(['PENDING', outcome]);
      expect(
        (await db.greenPointAccount.findUniqueOrThrow({ where: { userId: buyer.id } })).balance,
      ).toBe(500n);
      expect((await db.product.findUniqueOrThrow({ where: { id: primaryProduct } })).stock).toBe(
        stock,
      );
      const cart = await api('get', '/cart', buyer.token).expect(200);
      expect(cart.body.data.map((row: { id: string }) => row.id)).toEqual(cartItemIds);
      // QA-03: RolesGuard chặn SELLER trước khi kiểm chủ sở hữu (403); CUSTOMER khác không thấy đơn (404)
      await api('get', `/orders/${id}`, outsider).expect(403);
      await api('get', `/orders/${id}`, otherCustomer).expect(404);
      await api('get', '/payments/manage', buyer.token).expect(403);
      const management = await api('get', `/payments/manage?status=${outcome}`, admin).expect(200);
      expect(management.body.data.items).toContainEqual(
        expect.objectContaining({ id: pending.id, status: outcome }),
      );
    },
  );

  it('mua ngay thành công giữ giỏ hàng và ghi nhận thành công theo quyền sở hữu', async () => {
    const buyer = await createUser('CUSTOMER');
    await api('post', '/cart/items', buyer.token)
      .send({ productId: primaryProduct, quantity: 1 })
      .expect(201);
    const result = await api('post', '/checkout', buyer.token)
      .send({
        buyNow: { productId: primaryProduct, quantity: 2 },
        paymentMethod: 'MOCK',
        requestId: randomUUID(),
        expectedTotal: 968_498,
        address,
        voucherCode,
        points: 15,
      })
      .expect(201);
    const id = result.body.data.id;
    // QA-03: xác nhận thanh toán trước giao — đơn online chưa thanh toán chưa thể chuyển mốc giao hàng
    const pendingOrder = (await api('get', `/orders/${id}`, buyer.token).expect(200)).body.data;
    expect(pendingOrder.status).toBe('AWAITING_PAYMENT');
    await api('patch', `/shipments/${pendingOrder.subOrders[0].id}/status`, seller)
      .send({ expectedStatus: 'PROCESSING', status: 'READY' })
      .expect(404);
    // QA-03: SELLER gọi API của CUSTOMER → 403; CUSTOMER khác trả kết quả cho đơn không phải của mình → 404
    await api('post', `/payments/${id}/mock-result`, outsider)
      .send({ outcome: 'SUCCEEDED' })
      .expect(403);
    await api('post', `/payments/${id}/mock-result`, otherCustomer)
      .send({ outcome: 'SUCCEEDED' })
      .expect(404);
    const paid = await api('post', `/payments/${id}/mock-result`, buyer.token)
      .send({ outcome: 'SUCCEEDED' })
      .expect(201);
    expect(paid.body.data.status).toBe('SUCCEEDED');
    const cart = await api('get', '/cart', buyer.token).expect(200);
    expect(cart.body.data).toHaveLength(1);
    expect(
      (await db.greenPointAccount.findUniqueOrThrow({ where: { userId: buyer.id } })).balance,
    ).toBe(485n);
    const order = await api('get', `/orders/${id}`, buyer.token).expect(200);
    expect(order.body.data.status).toBe('PROCESSING');
  });

  it('lưu lựa chọn giao hàng theo shop và tạo đúng vận đơn mô phỏng', async () => {
    const buyer = await createUser('CUSTOMER');
    const cartItemIds: string[] = [];
    for (const productId of [primaryProduct, secondaryProduct]) {
      const item = await api('post', '/cart/items', buyer.token)
        .send({ productId, quantity: 1 })
        .expect(201);
      cartItemIds.push(item.body.data.id as string);
    }

    const [greenShopId, standardShopId] = shopIds;
    const shippingSelections = [{ shopId: greenShopId, method: 'GREEN' }];
    const quote = (selections: unknown) =>
      api('post', '/checkout/quote', buyer.token).send({
        cartItemIds,
        shippingSelections: selections,
      });
    await quote([...shippingSelections, { shopId: greenShopId, method: 'STANDARD' }]).expect(400);
    await quote([{ shopId: randomUUID(), method: 'GREEN' }]).expect(400);
    await quote([{ shopId: greenShopId, method: 'OTHER' }]).expect(400);

    const greenForQuantity = (quantity: number) => ({
      buyNow: { productId: primaryProduct, quantity },
      shippingSelections,
    });
    const atLimit = await api('post', '/checkout/quote', buyer.token).send(greenForQuantity(2)).expect(201);
    expect(atLimit.body.data.shops).toMatchObject([
      { shippingMethod: 'GREEN', shipmentWeightGrams: 10_000, greenShippingUnavailableReason: null },
    ]);
    const tooHeavy = greenForQuantity(3);
    const heavyQuote = await api('post', '/checkout/quote', buyer.token).send(tooHeavy).expect(201);
    expect(heavyQuote.body.data.shops).toMatchObject([{
      shippingMethod: 'STANDARD', shipmentWeightGrams: 15_000,
      greenShippingUnavailableReason: 'OVER_WEIGHT_LIMIT',
      shippingOptions: [{ method: 'STANDARD', shippingFee: 20_000 }],
    }]);
    await api('post', '/checkout', buyer.token).send({
      ...tooHeavy, paymentMethod: 'COD', requestId: randomUUID(),
      expectedTotal: heavyQuote.body.data.grandTotal, address,
    }).expect(409);

    const quoted = (await quote(shippingSelections).expect(201)).body.data;
    expect(quoted).toMatchObject({ shippingFee: 30_000, grandTotal: 530_000 });
    expect(quoted.shops).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          shopId: greenShopId,
          shippingMethod: 'GREEN',
          shippingFee: 20_000,
          shippingOptions: expect.arrayContaining([
            { method: 'STANDARD', shippingFee: 20_000 },
            { method: 'GREEN', shippingFee: 20_000 },
          ]),
        }),
        expect.objectContaining({
          shopId: standardShopId,
          shippingMethod: 'STANDARD',
          shippingFee: 10_000,
          shipmentWeightGrams: null,
          greenShippingUnavailableReason: 'UNKNOWN_WEIGHT',
          shippingOptions: [{ method: 'STANDARD', shippingFee: 10_000 }],
        }),
      ]),
    );

    const input = {
      cartItemIds,
      shippingSelections,
      paymentMethod: 'COD',
      requestId: randomUUID(),
      expectedTotal: 530_000,
      address,
    };
    const place = (orderInput: typeof input) =>
      api('post', '/checkout', buyer.token).send(orderInput);
    await db.product.update({ where: { id: primaryProduct }, data: { weightGrams: 10_001 } });
    try {
      await place(input).expect(409);
    } finally {
      await db.product.update({ where: { id: primaryProduct }, data: { weightGrams: 5_000 } });
    }
    const id = (await place(input).expect(201)).body.data.id as string;
    expect((await place(input).expect(201)).body.data.id).toBe(id);
    await place({ ...input, shippingSelections: [] }).expect(409);

    const detail = (await api('get', `/orders/${id}`, buyer.token).expect(200)).body.data;
    expect(detail.subOrders).toHaveLength(2);
    const shipments = (await api('get', '/shipments?status=PROCESSING', seller).expect(200)).body
      .data.items;
    for (const subOrder of detail.subOrders as { id: string; shopId: string }[]) {
      const method = subOrder.shopId === greenShopId ? 'GREEN' : 'STANDARD';
      expect(subOrder).toMatchObject({ shippingMethod: method });
      expect(shipments).toContainEqual(
        expect.objectContaining({ id: subOrder.id, shippingMethod: method }),
      );
      const ready = await api('patch', `/shipments/${subOrder.id}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      const prefix = method === 'GREEN' ? 'SIM-GREEN' : 'SIM';
      expect(ready.body.data.shipment.trackingCode).toBe(`${prefix}-${subOrder.id.toUpperCase()}`);
    }
  });

  it('phân quyền theo mốc giao hàng và chỉ cho Admin đối soát COD sau khi giao đủ', async () => {
    const buyer = await createUser('CUSTOMER');
    for (const productId of [primaryProduct, secondaryProduct]) {
      await api('post', '/cart/items', buyer.token).send({ productId, quantity: 1 }).expect(201);
    }
    const recycled = await db.packagingOption.findUniqueOrThrow({ where: { code: 'RECYCLED_PAPER' } });
    const placed = await api('post', '/checkout', buyer.token)
      .send({
        voucherCode,
        paymentMethod: 'COD',
        requestId: randomUUID(),
        expectedTotal: 480_000,
        address,
        packagingSelections: [{ shopId: shopIds[0], packagingOptionId: recycled.id }],
      })
      .expect(201);
    const id = placed.body.data.id as string;
    const customerOrder = () => api('get', `/orders/${id}`, buyer.token).expect(200);
    const initial = (await customerOrder()).body.data;
    expect(initial.subOrders).toHaveLength(2);
    expect(initial.payment).toMatchObject({ status: 'PENDING', expiresAt: null });
    // Day 3 DoD: đơn 2 shop → 2 snapshot CarbonMetric; bao bì xanh chỉ ở shop đã chọn.
    for (const subOrder of initial.subOrders as {
      shopId: string;
      ecoPackaging: boolean;
      packagingOption: { code: string };
      carbonMetric: { totalGrams: number; shippingGrams: number; packagingGrams: number; factorVersion: string };
    }[]) {
      const eco = subOrder.shopId === shopIds[0];
      expect(subOrder.ecoPackaging).toBe(eco);
      expect(subOrder.packagingOption.code).toBe(eco ? 'RECYCLED_PAPER' : 'STANDARD_BOX');
      expect(subOrder.carbonMetric.totalGrams).toBe(
        subOrder.carbonMetric.shippingGrams + subOrder.carbonMetric.packagingGrams,
      );
      expect(subOrder.carbonMetric.factorVersion).toMatch(/^\d{4}\./);
    }
    expect(await db.carbonMetric.count({ where: { subOrder: { masterOrderId: id } } })).toBe(2);
    const [first, second] = initial.subOrders as { id: string }[];
    const move = (
      token: string,
      target: string,
      expectedStatus: string,
      status: string,
      context?: { override?: boolean; note?: string },
    ) => api('patch', `/shipments/${target}/status`, token)
      .send({ expectedStatus, status, ...context });
    const reconcile = (token: string) => api('post', `/payments/${id}/reconcile-cod`, token);
    await move(outsider, first.id, 'PROCESSING', 'READY').expect(404);
    // Server tự suy ra nguồn: client gửi source → 400; Staff đổi READY phải bật override và ghi lý do
    await api('patch', `/shipments/${second.id}/status`, staff)
      .send({ expectedStatus: 'PROCESSING', status: 'READY', source: 'MANUAL', note: 'Thử' })
      .expect(400);
    await move(staff, second.id, 'PROCESSING', 'READY').expect(403);
    await move(staff, second.id, 'PROCESSING', 'READY', { override: true }).expect(400);
    await reconcile(admin).expect(409);
    for (const [target, token, context, source] of [
      [first.id, seller, {}, 'SELLER'],
      [second.id, staff, { override: true, note: 'Hỗ trợ người bán bàn giao đơn.' }, 'MANUAL'],
    ] as const) {
      const ready = await move(token, target, 'PROCESSING', 'READY', context).expect(200);
      expect(ready.body.data.shipment.trackingCode).toMatch(/^SIM-/);
      expect(ready.body.data.history.at(-1).source).toBe(source);
      await move(seller, target, 'READY', 'IN_TRANSIT').expect(403);
      await move(seller, target, 'READY', 'IN_TRANSIT', { override: true, note: 'Thử' }).expect(403);
      const picked = await move(staff, target, 'READY', 'IN_TRANSIT').expect(200);
      expect(picked.body.data.history.at(-1).source).toBe('SIMULATION');
      await move(staff, target, 'IN_TRANSIT', 'OUT_FOR_DELIVERY').expect(200);
    }
    await move(staff, first.id, 'OUT_FOR_DELIVERY', 'DELIVERED').expect(200);
    expect((await customerOrder()).body.data.payment.status).toBe('PENDING');
    await move(staff, second.id, 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED').expect(200);
    expect((await customerOrder()).body.data.status).toBe('DELIVERY_ISSUE');
    await move(staff, second.id, 'DELIVERY_FAILED', 'IN_TRANSIT').expect(200);
    await move(staff, second.id, 'IN_TRANSIT', 'OUT_FOR_DELIVERY').expect(200);
    await move(staff, second.id, 'OUT_FOR_DELIVERY', 'DELIVERED').expect(200);
    // Lặp lại thao tác giao thành công → không đổi gì, không cộng điểm lần 2.
    await move(staff, second.id, 'OUT_FOR_DELIVERY', 'DELIVERED').expect(200);
    const delivered = (await customerOrder()).body.data;
    expect(delivered.status).toBe('COMPLETED');
    // UC-08: shop A (≈450.000 ₫ thực trả sau voucher, bao bì tái chế) → floor(thực trả / 10.000) + 5 điểm;
    // shop B (1 ₫ tiền hàng) → 0 điểm nên không có bút toán.
    const shopA = await db.subOrder.findFirstOrThrow({ where: { masterOrderId: id, shopId: shopIds[0] } });
    const paidGoods = Number(shopA.subtotal) - Number(shopA.voucherDiscount) - Number(shopA.pointDiscount);
    const earned = await db.greenPointTransaction.findMany({
      where: { type: 'EARN', subOrder: { masterOrderId: id } },
      select: { points: true, idempotencyKey: true, subOrder: { select: { shopId: true } } },
    });
    expect(earned).toEqual([
      {
        points: Math.floor(paidGoods / 10_000) + 5,
        idempotencyKey: `earn:${shopA.id}`,
        subOrder: { shopId: shopIds[0] },
      },
    ]);
    // NV-01: giao đủ không đồng nghĩa đã nhận tiền → chờ đối soát thủ công, chưa có resolvedAt
    expect(delivered.payment).toMatchObject({
      status: 'PENDING_MANUAL_RECONCILIATION',
      resolvedAt: null,
      codReconciledAt: null,
    });
    expect(
      delivered.subOrders.find((shop: { id: string }) => shop.id === second.id).history,
    ).toHaveLength(8);

    const managedPayments = async (status: 'PENDING_MANUAL_RECONCILIATION' | 'SUCCEEDED') => {
      const { body } = await api('get', `/payments/manage?status=${status}`, admin).expect(200);
      return {
        includesOrder: body.data.items.some((payment: { masterOrderId: string }) => payment.masterOrderId === id),
        total: body.data.total as number,
      };
    };
    const pending = await managedPayments('PENDING_MANUAL_RECONCILIATION');
    const succeeded = await managedPayments('SUCCEEDED');
    expect(pending.includesOrder).toBe(true);
    expect(succeeded.includesOrder).toBe(false);

    // Mô phỏng dữ liệu cũ từng tự đánh dấu SUCCEEDED khi giao đủ nhưng chưa đối soát.
    await db.payment.update({ where: { masterOrderId: id }, data: { status: 'SUCCEEDED' } });
    expect(await managedPayments('PENDING_MANUAL_RECONCILIATION')).toEqual(pending);
    expect(await managedPayments('SUCCEEDED')).toEqual(succeeded);
    await db.payment.update({ where: { masterOrderId: id }, data: { status: 'PENDING_MANUAL_RECONCILIATION' } });

    await reconcile(staff).expect(403);
    await reconcile(buyer.token).expect(403);
    const confirmations = await Promise.all([reconcile(admin).expect(200), reconcile(admin).expect(200)]);
    const recorded = confirmations[0].body.data;
    expect(recorded).toMatchObject({ status: 'SUCCEEDED', codReconciledAt: expect.any(String) });
    expect(confirmations[1].body.data.codReconciledAt).toBe(recorded.codReconciledAt);
    expect((await customerOrder()).body.data.payment).toMatchObject({
      status: 'SUCCEEDED',
      codReconciledAt: recorded.codReconciledAt,
    });
    expect(await managedPayments('PENDING_MANUAL_RECONCILIATION')).toEqual({
      includesOrder: false,
      total: pending.total - 1,
    });
    expect(await managedPayments('SUCCEEDED')).toEqual({
      includesOrder: true,
      total: succeeded.total + 1,
    });
    expect(await db.paymentEvent.count({ where: { paymentId: recorded.id, status: 'SUCCEEDED' } })).toBe(1);
    expect(await db.auditLog.count({ where: { entityId: recorded.id, action: 'COD_RECONCILIATION' } })).toBe(1);
  });

  describe('Chuông thông báo', () => {
    interface Item { id: string; type: string; title: string; message: string; href: string; createdAt: string; unread: boolean }

    it('báo đặt hàng, tiến độ giao, khuyến mãi; đánh dấu đã xem theo mốc; chỉ khách của đơn thấy', async () => {
      const buyer = await createUser('CUSTOMER');
      const list = async (token = buyer.token) =>
        (await api('get', '/notifications', token).expect(200)).body.data as { items: Item[]; unreadCount: number };
      const code = `${voucherCode}-BELL`;
      // Voucher tạo bây giờ nhưng có ngày bắt đầu trong quá khứ vẫn là tin mới
      await api('post', '/promotions', admin).send({ ...voucher, code }).expect(201);

      await api('post', '/cart/items', buyer.token).send({ productId: primaryProduct, quantity: 1 }).expect(201);
      const placed = await api('post', '/checkout', buyer.token)
        .send({ paymentMethod: 'COD', requestId: randomUUID(), expectedTotal: 519_999, address })
        .expect(201);
      const orderId = placed.body.data.id as string;
      const { id: subOrderId } = await db.subOrder.findFirstOrThrow({ where: { masterOrderId: orderId } });
      const ofOrder = ({ items }: { items: Item[] }) =>
        items.filter((item) => item.href === `/orders/${orderId}`).map(({ title }) => title);

      const first = await list();
      expect(ofOrder(first)).toEqual(['Đặt hàng thành công']);
      expect(first.items).toContainEqual(expect.objectContaining({
        type: 'PROMOTION', message: expect.stringContaining(code), href: '/promotions', unread: true,
      }));
      expect(first.unreadCount).toBe(first.items.length);
      expect((await list(otherCustomer)).items.some((item) => item.href === `/orders/${orderId}`)).toBe(false);

      const seen = (until: string, token = buyer.token) => api('post', '/notifications/seen', token).send({ until });
      await seen(first.items[0].createdAt).expect(200);
      expect((await list()).unreadCount).toBe(0);
      // Mốc cũ hơn (tab khác gửi muộn) không làm tin đã xem thành chưa đọc
      await seen('2020-01-01T00:00:00.000Z').expect(200);
      expect((await list()).unreadCount).toBe(0);

      await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' }).expect(200);
      // Dòng lịch sử giữ nguyên trạng thái không phải tiến độ mới
      await db.orderStatusEvent.create({ data: { subOrderId, status: 'READY', source: 'AHAMOVE', note: 'Hãng hủy' } });
      for (const [from, to] of [['READY', 'IN_TRANSIT'], ['IN_TRANSIT', 'OUT_FOR_DELIVERY'], ['OUT_FOR_DELIVERY', 'DELIVERED']]) {
        await api('patch', `/shipments/${subOrderId}/status`, staff).send({ expectedStatus: from, status: to }).expect(200);
      }
      const progress = await list();
      expect(ofOrder(progress)).toEqual([
        'Giao hàng thành công', 'Đơn hàng đang giao đến bạn', 'Đơn hàng đang được vận chuyển',
        'Shop đã chuẩn bị xong hàng', 'Đặt hàng thành công',
      ]);
      // 4 mốc giao mới + 1 tin cộng Green Coins khi giao thành công (X-01)
      expect(progress.items.filter((item) => item.unread).map(({ type }) => type).toSorted()).toEqual([
        'DELIVERY', 'DELIVERY', 'DELIVERY', 'DELIVERY', 'GREEN_COINS',
      ]);
      expect(progress.unreadCount).toBe(5);

      await db.promotion.delete({ where: { code } });
      await seen('không phải ngày').expect(400);
      await api('get', '/notifications').expect(401);
    });

    it('người bán thấy đơn mới, khách hủy, hãng hủy vận đơn; Admin thấy yêu cầu hoàn tiền, Staff chỉ thấy vận chuyển', async () => {
      const buyer = await createUser('CUSTOMER');
      await api('post', '/cart/items', buyer.token).send({ productId: primaryProduct, quantity: 1 }).expect(201);
      const placed = await api('post', '/checkout', buyer.token)
        .send({ paymentMethod: 'MOCK', requestId: randomUUID(), expectedTotal: 519_999, address })
        .expect(201);
      const orderId = placed.body.data.id as string;
      const code = `GS-${orderId.slice(0, 8).toUpperCase()}`;
      const of = async (token: string) =>
        ((await api('get', '/notifications', token).expect(200)).body.data.items as Item[])
          .filter((item) => item.message.includes(code)).map(({ title, href }) => [title, href]);

      // Chưa trả tiền thì shop chưa có đơn để chuẩn bị
      expect(await of(seller)).toEqual([]);
      await api('post', `/payments/${orderId}/mock-result`, buyer.token).send({ outcome: 'SUCCEEDED' }).expect(201);
      expect(await of(seller)).toEqual([['Đơn hàng mới', '/seller/shipments']]);
      expect(await of(admin)).toEqual([]);

      await api('post', `/orders/${orderId}/cancel`, buyer.token).send({ reason: 'Đặt nhầm' }).expect(200);
      expect(await of(seller)).toEqual([
        ['Khách đã hủy đơn', '/seller/shipments'], ['Đơn hàng mới', '/seller/shipments'],
      ]);
      expect(await of(admin)).toEqual([['Yêu cầu hoàn tiền mới', '/admin/payments']]);
      expect(await of(staff)).toEqual([]);
      expect(await of(outsider)).toEqual([]);

      const refund = await db.refund.findFirstOrThrow({ where: { subOrder: { masterOrderId: orderId } } });
      await api('patch', `/refunds/${refund.id}/complete`, admin).send({}).expect(200);
      expect(await of(admin)).toEqual([['Yêu cầu hoàn tiền (đã xử lý)', `/admin/orders/${orderId}`]]);

      const { id: subOrderId } = await db.subOrder.findFirstOrThrow({ where: { masterOrderId: orderId } });
      const record = (status: 'READY' | 'IN_TRANSIT' | 'DELIVERY_FAILED', source: 'SELLER' | 'AHAMOVE' | 'MANUAL') =>
        db.orderStatusEvent.create({ data: { subOrderId, status, source } });
      await record('READY', 'SELLER');
      await record('READY', 'AHAMOVE');
      await record('IN_TRANSIT', 'AHAMOVE');
      await record('DELIVERY_FAILED', 'AHAMOVE');
      // Chuyển sang giao mô phỏng ghi lại cùng trạng thái → không báo thất bại lần hai
      await record('DELIVERY_FAILED', 'MANUAL');
      expect(await of(staff)).toEqual([
        ['Giao thất bại, cần xử lý', '/admin/shipments'], ['Ahamove hủy vận đơn, cần tạo lại', '/admin/shipments'],
      ]);
      expect((await of(seller))[0]).toEqual(['Ahamove hủy vận đơn, cần tạo lại', '/seller/shipments']);
    });

    it('báo kết quả thanh toán online và hoàn tiền, không báo lại việc khách tự hủy', async () => {
      const buyer = await createUser('CUSTOMER');
      await api('post', '/cart/items', buyer.token).send({ productId: primaryProduct, quantity: 1 }).expect(201);
      const placed = await api('post', '/checkout', buyer.token)
        .send({ paymentMethod: 'MOCK', requestId: randomUUID(), expectedTotal: 519_999, address })
        .expect(201);
      const orderId = placed.body.data.id as string;
      const titles = async () =>
        ((await api('get', '/notifications', buyer.token).expect(200)).body.data.items as Item[])
          .filter((item) => item.href === `/orders/${orderId}`).map(({ title }) => title);
      expect(await titles()).toEqual([]);
      await api('post', `/payments/${orderId}/mock-result`, buyer.token).send({ outcome: 'SUCCEEDED' }).expect(201);
      expect(await titles()).toEqual(['Thanh toán thành công']);

      await api('post', `/orders/${orderId}/cancel`, buyer.token).send({ reason: 'Đặt nhầm' }).expect(200);
      expect(await titles()).toEqual(['Thanh toán thành công']);
      const refund = await db.refund.findFirstOrThrow({ where: { subOrder: { masterOrderId: orderId } } });
      await api('patch', `/refunds/${refund.id}/complete`, admin).send({}).expect(200);
      expect(await titles()).toEqual(['Đã hoàn tiền', 'Thanh toán thành công']);
    });

    it('X-01: giao thành công một đơn con có điểm → khách thấy tin cộng Green Coins đúng số điểm', async () => {
      const buyer = await createUser('CUSTOMER');
      await api('post', '/cart/items', buyer.token).send({ productId: primaryProduct, quantity: 1 }).expect(201);
      const placed = await api('post', '/checkout', buyer.token)
        .send({ paymentMethod: 'COD', requestId: randomUUID(), expectedTotal: 519_999, address })
        .expect(201);
      const orderId = placed.body.data.id as string;
      const { id: subOrderId } = await db.subOrder.findFirstOrThrow({ where: { masterOrderId: orderId } });
      const coinItems = async (token = buyer.token) =>
        ((await api('get', '/notifications', token).expect(200)).body.data.items as Item[])
          .filter((item) => item.type === 'GREEN_COINS');
      // Đặt hàng chưa cộng điểm: điểm chỉ phát sinh khi giao thành công
      expect(await coinItems()).toEqual([]);

      await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' }).expect(200);
      for (const [from, to] of [['READY', 'IN_TRANSIT'], ['IN_TRANSIT', 'OUT_FOR_DELIVERY'], ['OUT_FOR_DELIVERY', 'DELIVERED']]) {
        await api('patch', `/shipments/${subOrderId}/status`, staff).send({ expectedStatus: from, status: to }).expect(200);
      }
      const earned = await db.greenPointTransaction.findUniqueOrThrow({ where: { idempotencyKey: `earn:${subOrderId}` } });
      expect(earned.points).toBeGreaterThan(0);
      expect(await coinItems()).toEqual([
        expect.objectContaining({
          id: `green-coins:${earned.id}`,
          title: 'Bạn được cộng Green Coins',
          message: `+${new Intl.NumberFormat('vi-VN').format(earned.points)} Green Coins · GS-${orderId.slice(0, 8).toUpperCase()}`,
          href: '/account/green-coins',
          unread: true,
        }),
      ]);
      expect((await coinItems(otherCustomer)).some((item) => item.id === `green-coins:${earned.id}`)).toBe(false);
    });
  });

  describe('Ahamove Staging', () => {
    const callbackPath = '/shipments/webhooks/ahamove';
    const webhookToken = 'staging-test-webhook-token-0000000000';
    const sendCallback = (payload: object) =>
      api('post', callbackPath).set('X-Ahamove-Webhook-Token', webhookToken).send(payload);

    beforeEach(() => {
      adapter.enabled = true;
      app.get(ConfigService).set('AHAMOVE_STAGING_ENABLED', true);
      app.get(ConfigService).set('AHAMOVE_STAGING_WEBHOOK_TOKEN', webhookToken);
    });

    afterEach(() => {
      adapter.enabled = false;
      app.get(ConfigService).set('AHAMOVE_STAGING_ENABLED', false);
      adapter.createOrder.mockReset();
      adapter.findOrderByTrackingNumber.mockReset();
      adapter.getOrderEvent.mockReset();
    });

    async function placeOrder() {
      const buyer = await createUser('CUSTOMER');
      await api('post', '/cart/items', buyer.token)
        .send({ productId: primaryProduct, quantity: 1 })
        .expect(201);
      const placed = await api('post', '/checkout', buyer.token)
        .send({ paymentMethod: 'COD', requestId: randomUUID(), expectedTotal: 519_999, address })
        .expect(201);
      const orderId = placed.body.data.id as string;
      const subOrder = await db.subOrder.findFirstOrThrow({ where: { masterOrderId: orderId } });
      return { buyer, orderId, subOrderId: subOrder.id };
    }

    it('tạo một vận đơn, nhận webhook báo tới trước phản hồi API và đồng bộ đến người mua', async () => {
      const { buyer, orderId, subOrderId } = await placeOrder();
      const carrierId = `AHA${run.replace(/-/g, '').toUpperCase()}`;
      const now = Math.floor(Date.now() / 1000) - 60;
      const pickup = { _id: carrierId, status: 'IN PROCESS', pickup_time: now + 10 };
      const delivered = {
        _id: `${carrierId}-1`, status: 'COMPLETED', complete_time: now + 30,
        path: [{}, { status: 'COMPLETED', tracking_number: subOrderId }],
      };
      adapter.createOrder.mockImplementationOnce(async ({ partnerOrderId }) => {
        await sendCallback({
          ...pickup, path: [{}, { tracking_number: partnerOrderId }],
        }).expect(200);
        return { orderId: carrierId, trackingNumber: partnerOrderId, trackingUrl: null };
      });
      const result = await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      expect(result.body.data).toMatchObject({
        status: 'IN_TRANSIT',
        shipment: { provider: 'AHAMOVE_STAGING', trackingCode: carrierId, dispatchStatus: 'CREATED' },
      });
      expect(adapter.createOrder).toHaveBeenCalledWith({ partnerOrderId: subOrderId });
      await api('post', `/shipments/${subOrderId}/dispatch`, seller).expect(200);
      expect(adapter.createOrder).toHaveBeenCalledTimes(1);
      await api('patch', `/shipments/${subOrderId}/status`, staff)
        .send({ expectedStatus: 'IN_TRANSIT', status: 'OUT_FOR_DELIVERY' })
        .expect(409);

      await api('post', callbackPath).send(delivered).expect(401);
      await sendCallback({ ...delivered, _id: 'OTHERORDER' }).expect(200);
      await sendCallback({ ...delivered, complete_time: now + 5 }).expect(200);
      expect((await db.subOrder.findUniqueOrThrow({ where: { id: subOrderId } })).status).toBe('IN_TRANSIT');
      await sendCallback(delivered).expect(200);
      await sendCallback(delivered).expect(200);
      await sendCallback(pickup).expect(200);

      const detail = await api('get', `/orders/${orderId}`, buyer.token).expect(200);
      expect(detail.body.data).toMatchObject({
        status: 'COMPLETED',
        payment: { status: 'PENDING', codReconciledAt: null },
        subOrders: [{ status: 'DELIVERED', shipment: { provider: 'AHAMOVE_STAGING', trackingCode: carrierId } }],
      });
      const history = await db.orderStatusEvent.findMany({
        where: { subOrderId, source: 'AHAMOVE' }, orderBy: { id: 'asc' },
      });
      expect(history.map(({ status }) => status)).toEqual(['IN_TRANSIT', 'DELIVERED']);
      const { body } = await api('get', '/payments/manage?status=PENDING', admin).expect(200);
      expect(body.data.items).toContainEqual(expect.objectContaining({
        masterOrderId: orderId, hasStagingShipment: true,
      }));
      await api('post', `/payments/${orderId}/reconcile-cod`, admin).expect(409);
    });

    it('không có webhook vẫn tự lấy trạng thái từ Ahamove, hỏi lại không ghi trùng lịch sử', async () => {
      const { buyer, orderId, subOrderId } = await placeOrder();
      const carrierId = `AHH${run.replace(/-/g, '').toUpperCase()}`;
      adapter.createOrder.mockResolvedValueOnce({
        orderId: carrierId, trackingNumber: subOrderId, trackingUrl: null,
      });
      await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);

      const sync = async (status: 'READY' | 'IN_TRANSIT' | 'DELIVERED', secondsAgo: number) => {
        const occurredAt = new Date(Date.now() - secondsAgo * 1000);
        adapter.getOrderEvent.mockImplementation(async (id) =>
          id === carrierId ? { orderId: id, callbackId: id, trackingNumber: subOrderId, status, occurredAt } : undefined,
        );
        await app.get(AhamoveStatusScheduler).sync();
        return (await db.subOrder.findUniqueOrThrow({ where: { id: subOrderId } })).status;
      };
      expect(await sync('READY', 40)).toBe('READY');
      expect(await sync('IN_TRANSIT', 30)).toBe('IN_TRANSIT');
      expect(await sync('IN_TRANSIT', 30)).toBe('IN_TRANSIT');
      expect(await sync('DELIVERED', 10)).toBe('DELIVERED');

      const history = await db.orderStatusEvent.findMany({
        where: { subOrderId, source: 'AHAMOVE' }, orderBy: { id: 'asc' },
      });
      expect(history.map(({ status }) => status)).toEqual(['IN_TRANSIT', 'DELIVERED']);
      const detail = await api('get', `/orders/${orderId}`, buyer.token).expect(200);
      expect(detail.body.data.status).toBe('COMPLETED');

      // Đã giao xong → không hỏi Ahamove nữa
      adapter.getOrderEvent.mockClear();
      await app.get(AhamoveStatusScheduler).sync();
      expect(adapter.getOrderEvent).not.toHaveBeenCalledWith(carrierId);
    });

    it('sau kết quả tạo không rõ chỉ tra cứu theo mã đối chiếu, kể cả khi chưa tìm thấy', async () => {
      const { subOrderId } = await placeOrder();
      const carrierId = `AHB${run.replace(/-/g, '').toUpperCase()}`;
      adapter.createOrder.mockRejectedValueOnce(new AhamoveStagingError('UNKNOWN', 'Hết thời gian chờ'));
      adapter.findOrderByTrackingNumber.mockResolvedValueOnce(null).mockResolvedValueOnce({
        orderId: carrierId, trackingNumber: subOrderId, trackingUrl: null,
        event: { orderId: carrierId, callbackId: carrierId, status: 'OUT_FOR_DELIVERY' },
      });

      const ready = await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      expect(ready.body.data.shipment.dispatchStatus).toBe('UNKNOWN');
      const retry = () => api('post', `/shipments/${subOrderId}/dispatch`, seller).expect(200);
      await api('post', `/shipments/${subOrderId}/dispatch`, outsider).expect(404);
      expect((await retry()).body.data.shipment.dispatchStatus).toBe('UNKNOWN');
      expect((await retry()).body.data).toMatchObject({
        status: 'OUT_FOR_DELIVERY',
        shipment: { trackingCode: carrierId, dispatchStatus: 'CREATED' },
      });
      expect(adapter.createOrder).toHaveBeenCalledTimes(1);
      expect(adapter.findOrderByTrackingNumber.mock.calls).toEqual([[subOrderId], [subOrderId]]);
    });

    it('sau khi hãng xác nhận từ chối tạo, chỉ một yêu cầu gửi lại tạo vận đơn', async () => {
      const { subOrderId } = await placeOrder();
      const carrierId = `AHC${run.replace(/-/g, '').toUpperCase()}`;
      adapter.createOrder
        .mockRejectedValueOnce(new AhamoveStagingError('NOT_CREATED', 'Vận đơn bị từ chối'))
        .mockResolvedValueOnce({ orderId: carrierId, trackingNumber: subOrderId, trackingUrl: null });

      const ready = await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      expect(ready.body.data.shipment.dispatchStatus).toBe('FAILED');
      const retry = () => api('post', `/shipments/${subOrderId}/dispatch`, seller).expect(200);
      await Promise.all([retry(), retry()]);

      expect(adapter.createOrder).toHaveBeenCalledTimes(2);
      expect(adapter.findOrderByTrackingNumber).not.toHaveBeenCalled();
      expect(await db.shipment.findUniqueOrThrow({ where: { subOrderId } })).toMatchObject({
        trackingCode: carrierId, dispatchStatus: 'CREATED',
      });
    });

    it('vận đơn kẹt được Admin/Staff chuyển sang giao mô phỏng, webhook cũ bị bỏ qua', async () => {
      const { buyer, orderId, subOrderId } = await placeOrder();
      const carrierId = `AHD${run.replace(/-/g, '').toUpperCase()}`;
      adapter.createOrder.mockResolvedValueOnce({
        orderId: carrierId, trackingNumber: subOrderId, trackingUrl: null,
      });
      const fallback = (token: string, note?: string) =>
        api('post', `/shipments/${subOrderId}/fallback-simulation`, token).send(note === undefined ? {} : { note });

      await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      // Vận đơn vừa tạo, chưa lỗi và chưa quá 1 giờ → chưa được chuyển
      await fallback(staff, 'Chưa có tài xế').expect(409);
      await db.orderStatusEvent.updateMany({
        where: { subOrderId }, data: { createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) },
      });
      await fallback(seller, 'Chưa có tài xế').expect(403);
      await fallback(staff).expect(400);
      await fallback(staff, '   ').expect(400);
      const moved = await fallback(staff, 'Chưa có tài xế sau 2 giờ').expect(200);
      expect(moved.body.data).toMatchObject({
        status: 'READY',
        shipment: { provider: 'SIMULATION', trackingCode: `SIM-${subOrderId.toUpperCase()}` },
      });
      expect(moved.body.data.history.at(-1)).toMatchObject({
        status: 'READY',
        source: 'MANUAL',
        note: `Chuyển sang giao mô phỏng (vận đơn Ahamove cũ: ${carrierId}). Lý do: Chưa có tài xế sau 2 giờ`,
      });
      await fallback(staff, 'Lần hai').expect(409);

      // Webhook của vận đơn Ahamove cũ không còn tác dụng
      await sendCallback({ _id: carrierId, status: 'COMPLETED', complete_time: Math.floor(Date.now() / 1000) })
        .expect(200);
      expect((await db.subOrder.findUniqueOrThrow({ where: { id: subOrderId } })).status).toBe('READY');

      for (const [from, to] of [
        ['READY', 'IN_TRANSIT'], ['IN_TRANSIT', 'OUT_FOR_DELIVERY'], ['OUT_FOR_DELIVERY', 'DELIVERED'],
      ]) {
        await api('patch', `/shipments/${subOrderId}/status`, staff)
          .send({ expectedStatus: from, status: to })
          .expect(200);
      }
      const detail = await api('get', `/orders/${orderId}`, buyer.token).expect(200);
      expect(detail.body.data).toMatchObject({
        status: 'COMPLETED',
        payment: { status: 'PENDING_MANUAL_RECONCILIATION' },
      });
    });

    it('vận đơn đã lấy hàng nhưng Ahamove im lặng quá 1 giờ cũng được chuyển sang giao mô phỏng', async () => {
      const { orderId, subOrderId } = await placeOrder();
      const carrierId = `AHE${run.replace(/-/g, '').toUpperCase()}`;
      adapter.createOrder.mockResolvedValueOnce({
        orderId: carrierId, trackingNumber: subOrderId, trackingUrl: null,
      });
      const fallback = (note: string) =>
        api('post', `/shipments/${subOrderId}/fallback-simulation`, admin).send({ note });

      await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      await sendCallback({
        _id: carrierId, status: 'IN PROCESS', pickup_time: Math.floor(Date.now() / 1000),
      }).expect(200);
      expect((await db.subOrder.findUniqueOrThrow({ where: { id: subOrderId } })).status).toBe('IN_TRANSIT');

      // Vận đơn tạo đã lâu nhưng Ahamove vừa báo lấy hàng → chưa coi là kẹt
      await db.shipment.update({
        where: { subOrderId }, data: { createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000) },
      });
      await fallback('Tài xế không cập nhật').expect(409);

      await db.orderStatusEvent.updateMany({
        where: { subOrderId }, data: { createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) },
      });
      // GS-07: im lặng 2 giờ nghĩa là mốc của hãng (pickup_time) cũng đã cũ 2 giờ.
      await db.shipment.update({
        where: { subOrderId }, data: { providerStatusAt: new Date(Date.now() - 2 * 60 * 60 * 1000) },
      });
      const moved = await fallback('Tài xế không cập nhật').expect(200);
      expect(moved.body.data).toMatchObject({
        status: 'IN_TRANSIT',
        shipment: { provider: 'SIMULATION', trackingCode: `SIM-${subOrderId.toUpperCase()}` },
      });
      expect(moved.body.data.history.at(-1)).toMatchObject({ status: 'IN_TRANSIT', source: 'MANUAL' });

      for (const [from, to] of [['IN_TRANSIT', 'OUT_FOR_DELIVERY'], ['OUT_FOR_DELIVERY', 'DELIVERED']]) {
        await api('patch', `/shipments/${subOrderId}/status`, staff)
          .send({ expectedStatus: from, status: to })
          .expect(200);
      }
      const payment = await db.payment.findUniqueOrThrow({ where: { masterOrderId: orderId } });
      expect(payment.status).toBe('PENDING_MANUAL_RECONCILIATION');
    });

    it('Ahamove hủy trước khi lấy hàng: giữ READY, không mất lượt, tạo lại được và bỏ qua tin của vận đơn cũ', async () => {
      const { buyer, orderId, subOrderId } = await placeOrder();
      const code = run.replace(/-/g, '').toUpperCase();
      const [first, second] = [`AHI${code}`, `AHJ${code}`];
      const now = Math.floor(Date.now() / 1000) - 120;
      const read = async () => (await api('get', `/orders/${orderId}`, buyer.token).expect(200)).body.data.subOrders[0];
      const cancelled = {
        _id: first, status: 'CANCELLED', cancel_time: now + 20, path: [{}, { tracking_number: subOrderId }],
      };
      adapter.createOrder.mockResolvedValueOnce({
        orderId: first, trackingNumber: subOrderId, trackingUrl: null,
      });
      await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      await sendCallback({ _id: first, status: 'ACCEPTED', accept_time: now + 10 }).expect(200);
      await sendCallback(cancelled).expect(200);
      await sendCallback(cancelled).expect(200);

      const waiting = await read();
      expect(waiting).toMatchObject({
        status: 'READY',
        attemptCount: 0,
        shipment: { provider: 'AHAMOVE_STAGING', trackingCode: null, dispatchStatus: 'FAILED', dispatchStartedAt: null },
      });
      expect(waiting.history.filter(({ source }: { source: string }) => source === 'AHAMOVE')).toEqual([
        expect.objectContaining({ status: 'READY', note: expect.stringContaining(first) }),
      ]);

      // Tin muộn của vận đơn cũ đến đúng lúc đang tạo lại → không được gắn mã cũ
      adapter.createOrder.mockImplementationOnce(async ({ partnerOrderId }) => {
        await sendCallback({ ...cancelled, status: 'ACCEPTED', accept_time: now + 10 }).expect(200);
        await sendCallback(cancelled).expect(200);
        return { orderId: second, trackingNumber: partnerOrderId, trackingUrl: null };
      });
      const recreated = await api('post', `/shipments/${subOrderId}/dispatch`, seller).expect(200);
      expect(adapter.createOrder.mock.calls).toEqual([
        [{ partnerOrderId: subOrderId }], [{ partnerOrderId: `${subOrderId}-2` }],
      ]);
      expect(recreated.body.data).toMatchObject({
        status: 'READY', shipment: { trackingCode: second, dispatchStatus: 'CREATED' },
      });

      await sendCallback(cancelled).expect(200);
      await sendCallback({
        _id: second, status: 'IN PROCESS', pickup_time: now + 60,
        path: [{}, { tracking_number: `${subOrderId}-2` }],
      }).expect(200);
      expect(await read()).toMatchObject({ status: 'IN_TRANSIT', attemptCount: 0, shipment: { trackingCode: second } });
    });

    it('chỉ tạo lại được 3 lần khi Ahamove liên tục hủy; tạo vận đơn lỗi không mất lượt; hết lượt thì chuyển giao mô phỏng', async () => {
      const { orderId, subOrderId } = await placeOrder();
      const code = run.replace(/-/g, '').toUpperCase();
      const now = Math.floor(Date.now() / 1000) - 120;
      const references = [subOrderId, `${subOrderId}-2`, `${subOrderId}-3`, `${subOrderId}-4`];
      const dispatch = () => api('post', `/shipments/${subOrderId}/dispatch`, seller);
      const bell = async (token: string) =>
        ((await api('get', '/notifications', token).expect(200)).body.data.items as { title: string; message: string }[])
          .filter(({ title, message }) =>
            title.startsWith('Ahamove') && message.includes(`GS-${orderId.slice(0, 8).toUpperCase()}`))
          .map(({ title, message }) => `${title}: ${message.split(' · ').at(-1)}`);

      for (const [index, reference] of references.entries()) {
        const carrierId = `AHK${index}${code}`;
        adapter.createOrder.mockResolvedValueOnce({
          orderId: carrierId, trackingNumber: reference, trackingUrl: null,
        });
        const created = index
          ? await dispatch().expect(200)
          : await api('patch', `/shipments/${subOrderId}/status`, seller)
              .send({ expectedStatus: 'PROCESSING', status: 'READY' })
              .expect(200);
        expect(created.body.data.shipment).toMatchObject({ trackingCode: carrierId, dispatchStatus: 'CREATED' });
        await sendCallback({
          _id: carrierId, status: 'CANCELLED', cancel_time: now + index, path: [{}, { tracking_number: reference }],
        }).expect(200);
        if (index === 2) {
          // Còn 1 lượt: Ahamove từ chối tạo vận đơn thì không mất lượt, bấm lại vẫn được
          adapter.createOrder.mockRejectedValueOnce(new AhamoveStagingError('NOT_CREATED', 'Từ chối'));
          expect((await dispatch().expect(200)).body.data.shipment.dispatchStatus).toBe('FAILED');
        }
      }

      const calls = adapter.createOrder.mock.calls.length;
      expect((await dispatch().expect(409)).body.message).toContain('hết 3 lần tạo lại');
      await api('post', `/shipments/${subOrderId}/dispatch`, staff).expect(409);
      expect(adapter.createOrder).toHaveBeenCalledTimes(calls);

      const waiting = await db.subOrder.findUniqueOrThrow({
        where: { id: subOrderId }, include: { shipment: true, history: { orderBy: { id: 'asc' } } },
      });
      expect(waiting).toMatchObject({
        status: 'READY', attemptCount: 0, shipment: { trackingCode: null, dispatchStatus: 'FAILED' },
      });
      expect(waiting.history.filter(({ source }) => source === 'AHAMOVE').map(({ note }) => note?.split('lấy hàng, ')[1]))
        .toEqual([
          'chờ tạo lại vận đơn (còn 3/3 lần).',
          'chờ tạo lại vận đơn (còn 2/3 lần).',
          'chờ tạo lại vận đơn (còn 1/3 lần).',
          'đã hết 3 lần tạo lại, chờ điều phối chuyển cách giao.',
        ]);
      const earlier = [1, 2, 3].map((left) => `Ahamove hủy vận đơn, cần tạo lại: Còn ${left}/3 lần tạo lại`);
      expect(await bell(seller)).toEqual([
        'Ahamove hủy vận đơn, hết lượt tạo lại: Chờ điều phối chuyển cách giao', ...earlier,
      ]);
      expect(await bell(staff)).toEqual([
        'Ahamove hủy vận đơn, hết lượt tạo lại: Cần chuyển sang giao mô phỏng', ...earlier,
      ]);

      const moved = await api('post', `/shipments/${subOrderId}/fallback-simulation`, staff)
        .send({ note: 'Ahamove hủy liên tục' })
        .expect(200);
      expect(moved.body.data).toMatchObject({ status: 'READY', shipment: { provider: 'SIMULATION' } });
      await api('patch', `/shipments/${subOrderId}/status`, staff)
        .send({ expectedStatus: 'READY', status: 'IN_TRANSIT' })
        .expect(200);
    });

    it('Ahamove báo giao thất bại thì được chuyển ngay sang giao mô phỏng để giao lại', async () => {
      const { buyer, orderId, subOrderId } = await placeOrder();
      const carrierId = `AHF${run.replace(/-/g, '').toUpperCase()}`;
      adapter.createOrder.mockResolvedValueOnce({
        orderId: carrierId, trackingNumber: subOrderId, trackingUrl: null,
      });

      await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      await sendCallback({
        // Tài xế đã lấy hàng rồi mới hủy → là một lần giao thất bại
        _id: carrierId, status: 'CANCELLED',
        pickup_time: Math.floor(Date.now() / 1000) - 60, cancel_time: Math.floor(Date.now() / 1000),
      }).expect(200);
      expect((await api('get', `/orders/${orderId}`, buyer.token).expect(200)).body.data.status)
        .toBe('DELIVERY_ISSUE');
      // Vận đơn Ahamove giao thất bại: cập nhật tay vẫn bị chặn, phải đi qua lối thoát
      await api('patch', `/shipments/${subOrderId}/status`, staff)
        .send({ expectedStatus: 'DELIVERY_FAILED', status: 'IN_TRANSIT' })
        .expect(409);

      const moved = await api('post', `/shipments/${subOrderId}/fallback-simulation`, admin)
        .send({ note: 'Ahamove hủy đơn, giao lại bằng mô phỏng' })
        .expect(200);
      expect(moved.body.data).toMatchObject({
        status: 'DELIVERY_FAILED',
        shipment: { provider: 'SIMULATION', trackingCode: `SIM-${subOrderId.toUpperCase()}` },
      });
      expect(moved.body.data.history.at(-1)).toMatchObject({ status: 'DELIVERY_FAILED', source: 'MANUAL' });

      for (const [from, to] of [
        ['DELIVERY_FAILED', 'IN_TRANSIT'], ['IN_TRANSIT', 'OUT_FOR_DELIVERY'], ['OUT_FOR_DELIVERY', 'DELIVERED'],
      ]) {
        await api('patch', `/shipments/${subOrderId}/status`, staff)
          .send({ expectedStatus: from, status: to })
          .expect(200);
      }
      expect((await api('get', `/orders/${orderId}`, buyer.token).expect(200)).body.data).toMatchObject({
        status: 'COMPLETED',
        payment: { status: 'PENDING_MANUAL_RECONCILIATION' },
      });
    });

    it('GS-07: READY 10:00, Ahamove ACCEPTED 10:55 → 11:00 chưa được chuyển giao mô phỏng, tin trùng/cũ không dời mốc', async () => {
      const { buyer, orderId, subOrderId } = await placeOrder();
      const carrierId = `AHG${run.replace(/-/g, '').toUpperCase()}`;
      adapter.createOrder.mockResolvedValueOnce({
        orderId: carrierId, trackingNumber: subOrderId, trackingUrl: null,
      });
      await api('patch', `/shipments/${subOrderId}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      // "Bây giờ" là 11:00: người bán xác nhận READY lúc 10:00 (60 phút trước), Ahamove nhận đơn lúc 10:55.
      const now = Date.now();
      const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000);
      const seconds = (date: Date) => Math.floor(date.getTime() / 1000);
      await db.orderStatusEvent.updateMany({ where: { subOrderId }, data: { createdAt: minutesAgo(60) } });
      await db.shipment.update({ where: { subOrderId }, data: { createdAt: minutesAgo(60) } });
      const historyBefore = await db.orderStatusEvent.count({ where: { subOrderId } });

      const accepted = { _id: carrierId, status: 'ACCEPTED', accept_time: seconds(minutesAgo(5)) };
      await sendCallback(accepted).expect(200);
      await sendCallback(accepted).expect(200);
      await sendCallback({ _id: carrierId, status: 'ASSIGNING', create_time: seconds(minutesAgo(59)) }).expect(200);

      const fallback = () =>
        api('post', `/shipments/${subOrderId}/fallback-simulation`, staff).send({ note: 'Ahamove im lặng' });
      await fallback().expect(409);
      // Mốc của hãng là lần ACCEPTED (tin trùng và tin cũ không dời mốc); trạng thái và nhật ký nội bộ giữ nguyên.
      const acceptedAt = new Date(seconds(minutesAgo(5)) * 1000);
      expect(await db.shipment.findUniqueOrThrow({ where: { subOrderId } })).toMatchObject({
        provider: 'AHAMOVE_STAGING', providerStatusAt: acceptedAt,
      });
      expect(await db.orderStatusEvent.count({ where: { subOrderId } })).toBe(historyBefore);
      // API trả mốc này cho giao diện.
      const detail = (await api('get', `/orders/${orderId}`, buyer.token).expect(200)).body.data;
      expect(detail.subOrders[0]).toMatchObject({
        status: 'READY',
        shipment: { provider: 'AHAMOVE_STAGING', providerStatusAt: acceptedAt.toISOString() },
      });

      // Hãng im lặng đủ 1 giờ kể từ ACCEPTED (tương đương 11:55) → được chuyển.
      await db.shipment.update({ where: { subOrderId }, data: { providerStatusAt: minutesAgo(60) } });
      const moved = await fallback().expect(200);
      expect(moved.body.data).toMatchObject({ status: 'READY', shipment: { provider: 'SIMULATION' } });
    });
  });

  const stocks = () => db.product.findMany({
    where: { id: { in: [primaryProduct, secondaryProduct] } },
    orderBy: { id: 'asc' },
    select: { id: true, stock: true },
  });

  async function placeTwoShopOrder(paymentMethod: 'COD' | 'MOCK') {
    const buyer = await createUser('CUSTOMER');
    for (const productId of [primaryProduct, secondaryProduct]) {
      await api('post', '/cart/items', buyer.token).send({ productId, quantity: 1 }).expect(201);
    }
    const { body } = await api('post', '/checkout', buyer.token)
      .send({ paymentMethod, requestId: randomUUID(), points: 100, expectedTotal: 520_000, address })
      .expect(201);
    const id = body.data.id as string;
    if (paymentMethod === 'MOCK') {
      await api('post', `/payments/${id}/mock-result`, buyer.token).send({ outcome: 'SUCCEEDED' }).expect(201);
    }
    return { id, buyer };
  }

  it('tìm trong Tiến độ giao hàng theo mã, người nhận, sản phẩm, shop, vận đơn; người bán chỉ thấy đơn của shop mình', async () => {
    const { id } = await placeTwoShopOrder('COD');
    const phone = `09${randomInt(10_000_000, 100_000_000)}`;
    const shopName = `Cửa hàng Mộc ${run}`;
    await db.masterOrder.update({
      where: { id },
      data: {
        phone, recipientName: `Nguyễn Thị Hồng ${run}`,
        subOrders: { updateMany: { where: { shopId: shopIds[0] }, data: { shopName } } },
      },
    });
    const subOrders = await db.subOrder.findMany({ where: { masterOrderId: id }, include: { items: true } });
    const first = subOrders.find(({ shopId }) => shopId === shopIds[0])!;
    const second = subOrders.find(({ shopId }) => shopId === shopIds[1])!;
    const both = [first.id, second.id].toSorted();
    const find = async (search: string, token = staff, status = '') => {
      const query = { search, ...(status && { status }) };
      const { items, total } = (await api('get', '/shipments', token).query(query).expect(200)).body.data;
      expect(total).toBe(items.length);
      return (items as { id: string }[]).map((order) => order.id).toSorted();
    };

    const code = `GS-${id.slice(0, 8).toUpperCase()}`;
    for (const token of [staff, admin, seller]) expect(await find(code, token)).toEqual(both);
    for (const search of [code, id, phone, shopName]) expect(await find(search, outsider)).toEqual([]);
    expect(await find(`+84 ${phone.slice(1, 4)} ${phone.slice(4)}`)).toEqual(both);
    expect(await find(`  nguyen thi hong ${run} `, seller)).toEqual(both);
    expect(await find(`cua hang moc ${run}`)).toEqual([first.id]);
    expect(await find(`${run}%`)).toEqual([]);

    await db.orderItem.update({ where: { id: second.items[0].id }, data: { productName: `Ống hút tre ${run}` } });
    expect(await find(`ống hút tre ${run}`, seller)).toEqual([second.id]);
    const ready = await api('patch', `/shipments/${first.id}/status`, seller)
      .send({ expectedStatus: 'PROCESSING', status: 'READY' })
      .expect(200);
    expect(await find(ready.body.data.shipment.trackingCode.toLowerCase())).toEqual([first.id]);
    expect(await find(code, staff, 'READY')).toEqual([first.id]);
    expect(await find(code, seller, 'PROCESSING')).toEqual([second.id]);
    await api('get', `/shipments?search=${'a'.repeat(101)}`, staff).expect(400);
  });

  it('khách tìm đơn của mình theo mã, sản phẩm, shop, vận đơn; không thấy đơn của khách khác', async () => {
    const { id, buyer } = await placeTwoShopOrder('COD');
    const other = await placeTwoShopOrder('COD');
    // Đơn thứ hai của cùng khách để chắc chắn tìm kiếm có lọc bớt
    await api('post', '/cart/items', buyer.token).send({ productId: primaryProduct, quantity: 1 }).expect(201);
    const placed = await api('post', '/checkout', buyer.token)
      .send({ paymentMethod: 'COD', requestId: randomUUID(), expectedTotal: 519_999, address })
      .expect(201);
    const second = placed.body.data.id as string;
    const find = async (search: string, token = buyer.token) => {
      const { items, total } = (await api('get', '/orders', token).query({ search }).expect(200)).body.data;
      expect(total).toBe(items.length);
      return (items as { id: string }[]).map((order) => order.id).toSorted();
    };
    const [subOrder] = await db.subOrder.findMany({
      where: { masterOrderId: id, shopId: shopIds[0] }, include: { items: true },
    });
    await db.subOrder.update({ where: { id: subOrder.id }, data: { shopName: `Cửa hàng Mộc ${run}` } });
    await db.orderItem.update({ where: { id: subOrder.items[0].id }, data: { productName: `Túi vải ${run}` } });

    const code = (orderId: string) => `GS-${orderId.slice(0, 8).toUpperCase()}`;
    expect(await find('')).toEqual([id, second].toSorted());
    expect(await find(` ${code(id)} `)).toEqual([id]);
    expect(await find(second)).toEqual([second]);
    expect(await find(`tui vai ${run}`)).toEqual([id]);
    expect(await find(`cua hang moc ${run}`)).toEqual([id]);
    for (const search of [code(other.id), other.id, `${run}%`]) expect(await find(search)).toEqual([]);
    for (const search of [code(id), `Túi vải ${run}`]) expect(await find(search, other.buyer.token)).toEqual([]);

    const ready = await api('patch', `/shipments/${subOrder.id}/status`, seller)
      .send({ expectedStatus: 'PROCESSING', status: 'READY' })
      .expect(200);
    expect(await find(ready.body.data.shipment.trackingCode)).toEqual([id]);
    await api('get', `/orders?search=${'a'.repeat(101)}`, buyer.token).expect(400);
  });

  describe('UC-21: tra cứu đơn tổng toàn sàn', () => {
    const path = '/orders/manage';
    const phone = `09${randomInt(10_000_000, 100_000_000)}`;
    const international = `+84${phone.slice(1)}`;
    const day = { from: '2024-02-29', to: '2024-02-29' };
    const list = async (query: Record<string, string | number>, token = staff) =>
      (await api('get', path, token).query(query).expect(200)).body.data;
    let paid: Awaited<ReturnType<typeof placeTwoShopOrder>>;
    let legacyId: string;

    beforeAll(async () => {
      // Hai khách khác nhau gửi tới cùng SĐT, ở hai đầu ngày theo giờ Việt Nam.
      paid = await placeTwoShopOrder('MOCK');
      legacyId = (await placeTwoShopOrder('COD')).id;
      await db.masterOrder.update({
        where: { id: paid.id },
        data: {
          phone, createdAt: new Date('2024-02-28T17:00:00.000Z'),
          subOrders: { updateMany: { where: { shopId: shopIds[0] }, data: { shopName: 'Cửa hàng Tre Xanh' } } },
        },
      });
      // Dữ liệu cũ tự ghi SUCCEEDED khi giao đủ, dù chưa đối soát COD.
      await db.masterOrder.update({
        where: { id: legacyId },
        data: {
          phone: international, createdAt: new Date('2024-02-29T16:59:59.999Z'),
          status: 'COMPLETED',
          subOrders: { updateMany: { where: {}, data: { status: 'DELIVERED' } } },
          payment: { update: { status: 'SUCCEEDED' } },
        },
      });
    });

    it('chặn khách và chủ shop, vẫn giới hạn API khách hàng theo chủ đơn', async () => {
      for (const route of [path, `${path}/${paid.id}`]) {
        await api('get', route).expect(401);
        await api('get', route, paid.buyer.token).expect(403);
        await api('get', route, seller).expect(403);
      }
      await api('get', `/orders/${paid.id}`, otherCustomer).expect(404);
      await api('get', `${path}/${randomUUID()}`, staff).expect(404);
      for (const token of [staff, admin]) {
        await api('post', `/orders/${paid.id}/cancel`, token).send({ reason: 'Không phải chủ đơn' }).expect(403);
      }
    });

    it('Admin và Staff tìm bằng mã hiển thị hoặc UUID, xem chi tiết mà không lộ trường nội bộ', async () => {
      const { id } = paid;
      const code = `GS-${id.slice(0, 8).toUpperCase()}`;
      for (const [token, search] of [[admin, code], [staff, id]]) {
        const result = await list({ search }, token);
        expect(result).toMatchObject({
          items: [{ id, recipientName: address.recipientName, phone, subOrderCount: 2, hasStagingShipment: false }],
          meta: { total: 1 },
        });
        const detail = (await api('get', `${path}/${id}`, token).expect(200)).body.data;
        expect(detail).toMatchObject({ id, phone, addressLine: address.addressLine, payment: { method: 'MOCK' } });
        expect(detail.subOrders).toHaveLength(2);
        for (const key of ['requestId', 'requestHash', 'userId']) {
          expect(result.items[0]).not.toHaveProperty(key);
          expect(detail).not.toHaveProperty(key);
        }
      }
    });

    it('tìm cả hai dạng SĐT, phân trang theo đơn tổng từ mới đến cũ và tính trọn ngày Việt Nam', async () => {
      expect(await list({ ...day, search: phone, limit: 1 })).toMatchObject({
        items: [{ id: legacyId }], meta: { total: 2, page: 1, limit: 1, totalPages: 2 },
      });
      expect(await list({ ...day, search: international, limit: 1, page: 2 })).toMatchObject({
        items: [{ id: paid.id }], meta: { total: 2, page: 2, limit: 1, totalPages: 2 },
      });
      expect((await list({ search: phone, to: '2024-02-28' })).items).toEqual([]);
      expect((await list({ search: phone, from: '2024-03-01' })).items).toEqual([]);
    });

    it('lọc phối hợp theo tên shop lúc đặt, trạng thái đơn và thanh toán, kể cả COD cũ chưa đối soát', async () => {
      const filters = { ...day, search: phone, shop: 'Tre Xanh', status: 'PROCESSING', paymentStatus: 'SUCCEEDED' };
      expect((await list(filters)).items).toMatchObject([{ id: paid.id, subOrderCount: 2 }]);
      expect((await list({ ...filters, shop: 'Shop khác' })).items).toEqual([]);
      expect((await list({ ...filters, status: 'COMPLETED' })).items).toEqual([]);
      expect((await list({ search: phone, paymentStatus: 'SUCCEEDED' })).items).toMatchObject([{ id: paid.id }]);
      expect((await list({ search: phone, paymentStatus: 'PENDING_MANUAL_RECONCILIATION' })).items)
        .toMatchObject([{ id: legacyId }]);
    });

    it('từ chối trạng thái, ngày và phân trang không hợp lệ', async () => {
      for (const query of [
        { status: 'READY' }, { paymentStatus: 'PAID' }, { from: '2024-02-30' },
        { from: '2024-03-01', to: '2024-02-29' }, { page: 0 }, { limit: 101 },
      ]) {
        await api('get', path, admin).query(query).expect(400);
      }
    });
  });

  async function cancellationState(orderId: string, userId: string) {
    const [order, inventory, account, ledger] = await Promise.all([
      db.masterOrder.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          payment: { include: { events: { orderBy: { id: 'asc' } } } },
          subOrders: {
            orderBy: { id: 'asc' },
            include: { refund: true, history: { orderBy: { id: 'asc' } } },
          },
        },
      }),
      stocks(),
      db.greenPointAccount.findUniqueOrThrow({ where: { userId } }),
      db.greenPointTransaction.findMany({ where: { masterOrderId: orderId }, orderBy: { id: 'asc' } }),
    ]);
    return { order, inventory, balance: account.balance, ledger };
  }

  describe('UC-07: POST /orders/:id/cancel', () => {
    const reason = 'Đặt nhầm cả đơn';

    function cancel(id: string, token?: string) {
      return api('post', `/orders/${id}/cancel`, token).send({ reason });
    }

    it.each(['COD', 'MOCK'] as const)('hủy cả đơn %s, hoàn kho và điểm đúng một lần', async (method) => {
      const stockBefore = await stocks();
      const { id, buyer } = await placeTwoShopOrder(method);
      const before = await cancellationState(id, buyer.id);
      expect(before.order.subOrders.map(({ status }) => status)).toEqual(['PROCESSING', 'PROCESSING']);
      expect(before.balance).toBe(400n);
      expect(before.inventory).toEqual(stockBefore.map((product) => ({ ...product, stock: product.stock - 1 })));

      const attempts = await Promise.all([cancel(id, buyer.token), cancel(id, buyer.token)]);
      expect(attempts.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);
      expect(attempts.find(({ status }) => status === 200)?.body.data).toEqual({ orderId: id, status: 'CANCELLED' });

      const after = await cancellationState(id, buyer.id);
      expect(after.order.status).toBe('CANCELLED');
      expect(after.inventory).toEqual(stockBefore);
      expect(after.balance).toBe(500n);
      expect(after.ledger.reduce((sum, entry) => sum + entry.points, 0)).toBe(0);
      expect(after.order.subOrders).toHaveLength(2);
      for (const child of after.order.subOrders) {
        expect(child.status).toBe('CANCELLED');
        expect(child.history.filter(({ status }) => status === 'CANCELLED')).toEqual([
          expect.objectContaining({ source: 'CUSTOMER', actorUserId: buyer.id, note: reason }),
        ]);
        if (method === 'MOCK') {
          expect(child.refund).toMatchObject({ status: 'PENDING', reason, amount: child.grandTotal });
        } else {
          expect(child.refund).toBeNull();
        }
      }
      if (method === 'COD') {
        expect(after.order.payment).toMatchObject({ method, status: 'CANCELLED', resolvedAt: expect.any(Date) });
        expect(after.order.payment?.amount.toString()).toBe('0');
        expect(after.order.payment?.events.map(({ status }) => status)).toEqual(['PENDING', 'CANCELLED']);
      } else {
        expect(after.order.payment).toEqual(before.order.payment);
      }
    });

    it('từ chối người ngoài và trả 409 khi một đơn con đã READY, giữ nguyên các đơn con', async () => {
      const { id, buyer } = await placeTwoShopOrder('COD');
      const eligible = await cancellationState(id, buyer.id);
      await cancel(id).expect(401);
      await cancel(id, outsider).expect(403);
      await cancel(id, otherCustomer).expect(404);
      await cancel(randomUUID(), buyer.token).expect(404);
      await api('post', `/orders/${id}/cancel`, buyer.token).send({ reason: '  ' }).expect(400);
      expect(await cancellationState(id, buyer.id)).toEqual(eligible);

      const target = eligible.order.subOrders[1];
      await api('patch', `/shipments/${target.id}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      const before = await cancellationState(id, buyer.id);
      expect(before.order.subOrders.map(({ status }) => status)).toEqual(['PROCESSING', 'READY']);
      await cancel(id, buyer.token).expect(409);
      expect(await cancellationState(id, buyer.id)).toEqual(before);
    });

    it('tuần tự hóa thao tác hủy toàn bộ với xác nhận READY của người bán', async () => {
      const { id, buyer } = await placeTwoShopOrder('COD');
      const before = await cancellationState(id, buyer.id);
      const target = before.order.subOrders[1];
      const [cancellation, ready] = await Promise.all([
        cancel(id, buyer.token),
        api('patch', `/shipments/${target.id}/status`, seller)
          .send({ expectedStatus: 'PROCESSING', status: 'READY' }),
      ]);
      const after = await cancellationState(id, buyer.id);
      const childStatuses = after.order.subOrders.map(({ status }) => status);
      if (cancellation.status === 200) {
        expect(ready.status).toBe(404);
        expect(childStatuses).toEqual(['CANCELLED', 'CANCELLED']);
      } else {
        expect([cancellation.status, ready.status]).toEqual([409, 200]);
        expect(childStatuses).toEqual(['PROCESSING', 'READY']);
        expect(after.inventory).toEqual(before.inventory);
        expect(after.ledger).toEqual(before.ledger);
        expect(after.order.payment).toEqual(before.order.payment);
      }
    });

    it('hoàn tác cả đơn khi xử lý đơn con thứ hai bị lỗi', async () => {
      const { id, buyer } = await placeTwoShopOrder('MOCK');
      const before = await cancellationState(id, buyer.id);
      const events = app.get(EventEmitter2);
      const cancelledIds: string[] = [];
      function failSecondCancellation(event: SubOrderCancelledEvent) {
        if (event.masterOrderId !== id) return;
        cancelledIds.push(event.subOrderId);
        if (cancelledIds.length === 2) throw new InternalServerErrorException('Lỗi E2E ở đơn con thứ hai');
      }
      events.prependListener(DomainEvent.SubOrderCancelled, failSecondCancellation);
      try {
        await cancel(id, buyer.token).expect(500);
        expect(cancelledIds).toHaveLength(2);
        expect(await cancellationState(id, buyer.id)).toEqual(before);
      } finally {
        events.off(DomainEvent.SubOrderCancelled, failSecondCancellation);
      }
    });
  });

  describe('UC-12: người bán hủy đơn con đang xử lý', () => {
    const reason = 'Sản phẩm đã hết hàng';
    const cancel = (id: string, token: string, note: string | undefined = reason, override = false) =>
      api('patch', `/shipments/${id}/status`, token)
        .send({ expectedStatus: 'PROCESSING', status: 'CANCELLED', note, override });

    it.each(['MOCK', 'COD'] as const)('hủy đơn con %s và chỉ hoàn phần của đơn con đó', async (method) => {
      const { id, buyer } = await placeTwoShopOrder(method);
      const before = await cancellationState(id, buyer.id);
      const target = before.order.subOrders.find(({ shopId }) => shopId === shopIds[0])!;
      const sibling = before.order.subOrders.find(({ shopId }) => shopId === shopIds[1])!;
      const refundPoints = allocateSpentPoints(before.order.subOrders.map((subOrder) => ({
        id: subOrder.id,
        pointDiscount: Number(subOrder.pointDiscount),
      }))).get(target.id)!;
      expect(target.status).toBe('PROCESSING');
      expect(refundPoints).toBeGreaterThan(0);

      const cancelled = await cancel(target.id, seller, `  ${reason}  `).expect(200);
      expect(cancelled.body.data).toMatchObject({ id: target.id, status: 'CANCELLED' });
      expect(cancelled.body.data.history.at(-1)).toMatchObject({ status: 'CANCELLED', source: 'SELLER', note: reason });

      const after = await cancellationState(id, buyer.id);
      const cancelledChild = after.order.subOrders.find(({ id }) => id === target.id)!;
      expect(after.order.status).toBe('PROCESSING');
      expect(after.order.subOrders.find(({ id }) => id === sibling.id)).toEqual(sibling);
      expect(cancelledChild.history.filter(({ status }) => status === 'CANCELLED')).toEqual([
        expect.objectContaining({ source: 'SELLER', actorUserId: sellerId, note: reason }),
      ]);
      expect(after.inventory).toEqual(before.inventory.map((product) => ({
        ...product,
        stock: product.stock + (product.id === primaryProduct ? 1 : 0),
      })));
      expect(after.balance).toBe(before.balance + BigInt(refundPoints));
      expect(after.ledger.filter(({ type }) => type === 'REFUND')).toEqual([
        expect.objectContaining({ points: refundPoints, subOrderId: target.id }),
      ]);
      if (method === 'MOCK') {
        expect(after.order.payment).toEqual(before.order.payment);
        expect(cancelledChild.refund).toMatchObject({
          status: 'PENDING',
          amount: target.grandTotal,
          reason,
          requestedById: sellerId,
        });
      } else {
        expect(cancelledChild.refund).toBeNull();
        expect(after.order.payment).toMatchObject({ status: 'PENDING' });
        expect(after.order.payment?.amount).toEqual(before.order.payment?.amount.minus(target.grandTotal));
      }

      await cancel(target.id, seller).expect(404);
      expect(await cancellationState(id, buyer.id)).toEqual(after);
    });

    it('kiểm tra chủ shop, lý do bắt buộc và trạng thái PROCESSING trước khi hủy', async () => {
      const { id, buyer } = await placeTwoShopOrder('COD');
      const processing = await cancellationState(id, buyer.id);
      const target = processing.order.subOrders[0];
      await cancel(target.id, outsider).expect(404);
      await cancel(target.id, buyer.token).expect(403);
      await cancel(target.id, seller, '   ').expect(400);
      await api('patch', `/shipments/${target.id}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'CANCELLED' })
        .expect(400);
      await cancel(target.id, seller, reason, true).expect(403);
      await cancel(target.id, staff).expect(400);
      await cancel(target.id, admin, reason, true).expect(400);
      expect(await cancellationState(id, buyer.id)).toEqual(processing);

      await api('patch', `/shipments/${target.id}/status`, seller)
        .send({ expectedStatus: 'PROCESSING', status: 'READY' })
        .expect(200);
      const ready = await cancellationState(id, buyer.id);
      await cancel(target.id, seller).expect(409);
      expect(await cancellationState(id, buyer.id)).toEqual(ready);
    });

    it('chỉ một thao tác hủy hoặc xác nhận READY của người bán được áp dụng', async () => {
      const { id, buyer } = await placeTwoShopOrder('COD');
      const before = await cancellationState(id, buyer.id);
      const target = before.order.subOrders.find(({ shopId }) => shopId === shopIds[0])!;
      const [cancellation, ready] = await Promise.all([
        cancel(target.id, seller),
        api('patch', `/shipments/${target.id}/status`, seller).send({ expectedStatus: 'PROCESSING', status: 'READY' }),
      ]);
      const after = await cancellationState(id, buyer.id);
      const child = after.order.subOrders.find(({ id }) => id === target.id)!;
      if (cancellation.status === 200) {
        expect(ready.status).toBe(404);
        expect(child.status).toBe('CANCELLED');
        expect(child.history.filter(({ status }) => status === 'CANCELLED')).toHaveLength(1);
        expect(after.ledger.filter(({ type }) => type === 'REFUND')).toHaveLength(1);
      } else {
        expect([cancellation.status, ready.status]).toEqual([409, 200]);
        expect(child.status).toBe('READY');
        expect(after.inventory).toEqual(before.inventory);
        expect(after.ledger).toEqual(before.ledger);
        expect(after.order.payment).toEqual(before.order.payment);
      }
    });
  });

  describe('Lõi xanh: Carbon Footprint, Eco-Packaging, Green Coins, hủy đơn con và hoàn tiền', () => {
    it('báo giá trả CO2e từng đơn con theo phương thức giao và bao bì, kèm điểm dự kiến', async () => {
      const buyer = await createUser('CUSTOMER');
      const item = await api('post', '/cart/items', buyer.token)
        .send({ productId: primaryProduct, quantity: 1 })
        .expect(201);
      const options = (await api('get', '/packaging-options').expect(200)).body.data as {
        id: string;
        code: string;
        isEco: boolean;
      }[];
      expect(options.map(({ code }) => code)).toEqual(['STANDARD_BOX', 'RECYCLED_PAPER', 'REUSABLE_BAG']);
      const quote = (selection?: { method: string; packaging?: string }) =>
        api('post', '/checkout/quote', buyer.token)
          .send({
            cartItemIds: [item.body.data.id],
            province: address.province,
            shippingSelections: selection ? [{ shopId: shopIds[0], method: selection.method }] : undefined,
            packagingSelections: selection?.packaging
              ? [{ shopId: shopIds[0], packagingOptionId: options.find((o) => o.code === selection.packaging)!.id }]
              : undefined,
          })
          .expect(201);
      const standard = (await quote()).body.data;
      const green = (await quote({ method: 'GREEN', packaging: 'REUSABLE_BAG' })).body.data;
      expect(standard.shops[0].carbon).toMatchObject({
        shippingMethod: 'STANDARD',
        packagingCode: 'STANDARD_BOX',
        weightGrams: 5_000,
        weightEstimated: false,
        savedGrams: 0,
      });
      expect(green.shops[0].carbon).toMatchObject({ shippingMethod: 'GREEN', packagingCode: 'REUSABLE_BAG' });
      expect(green.carbon.totalGrams).toBeLessThan(standard.carbon.totalGrams);
      expect(green.carbon.savedGrams).toBe(standard.carbon.totalGrams - green.carbon.totalGrams);
      // 499.999 ₫ → 49 điểm gốc; giao xanh ×1,5 → 73; bao bì xanh +5 → 78
      expect(standard.estimatedPoints).toBe(49);
      expect(green.estimatedPoints).toBe(78);
      await api('post', '/checkout/quote', buyer.token)
        .send({
          cartItemIds: [item.body.data.id],
          packagingSelections: [{ shopId: shopIds[0], packagingOptionId: randomUUID() }],
        })
        .expect(400);
    });

    it('UC-07/UC-19: hủy 1 đơn con của đơn 2 shop đã trả online → đơn tổng COMPLETED, hoàn điểm đúng, refund chờ Admin', async () => {
      const buyer = await createUser('CUSTOMER'); // số dư 500 điểm
      for (const productId of [primaryProduct, secondaryProduct]) {
        await api('post', '/cart/items', buyer.token).send({ productId, quantity: 1 }).expect(201);
      }
      const stockBefore = (await db.product.findUniqueOrThrow({ where: { id: secondaryProduct } })).stock;
      const placed = await api('post', '/checkout', buyer.token)
        .send({
          paymentMethod: 'MOCK',
          requestId: randomUUID(),
          points: 100,
          expectedTotal: 520_000,
          address,
        })
        .expect(201);
      const id = placed.body.data.id as string;
      await api('post', `/payments/${id}/mock-result`, buyer.token).send({ outcome: 'SUCCEEDED' }).expect(201);
      const spend = await db.greenPointTransaction.findUniqueOrThrow({ where: { idempotencyKey: `spend:${id}` } });
      expect(spend).toMatchObject({ type: 'SPEND', points: -100, balanceAfter: 400n });

      const order = (await api('get', `/orders/${id}`, buyer.token).expect(200)).body.data;
      const shopA = order.subOrders.find((subOrder: { shopId: string }) => subOrder.shopId === shopIds[0]);
      const shopB = order.subOrders.find((subOrder: { shopId: string }) => subOrder.shopId === shopIds[1]);
      for (const [from, to, token] of [
        ['PROCESSING', 'READY', seller],
        ['READY', 'IN_TRANSIT', staff],
        ['IN_TRANSIT', 'OUT_FOR_DELIVERY', staff],
        ['OUT_FOR_DELIVERY', 'DELIVERED', staff],
      ] as const) {
        await api('patch', `/shipments/${shopA.id}/status`, token).send({ expectedStatus: from, status: to }).expect(200);
      }
      await api('post', `/orders/${id}/sub-orders/${shopA.id}/cancel`, buyer.token)
        .send({ reason: 'Muốn hủy hàng đã giao' })
        .expect(409);
      await api('post', `/orders/${id}/sub-orders/${shopB.id}/cancel`, otherCustomer)
        .send({ reason: 'Không phải đơn của tôi' })
        .expect(404);
      await api('post', `/orders/${id}/sub-orders/${shopB.id}/cancel`, buyer.token).send({ reason: '' }).expect(400);

      const cancelled = await api('post', `/orders/${id}/sub-orders/${shopB.id}/cancel`, buyer.token)
        .send({ reason: 'Đặt nhầm sản phẩm' })
        .expect(200);
      // Lỗ hổng rollup đã sửa: 1 đơn con DELIVERED + 1 đơn con CANCELLED → COMPLETED, không kẹt SHIPPING.
      expect(cancelled.body.data).toMatchObject({ status: 'CANCELLED', orderStatus: 'COMPLETED' });
      await api('post', `/orders/${id}/sub-orders/${shopB.id}/cancel`, buyer.token)
        .send({ reason: 'Bấm lại' })
        .expect(409);
      expect((await db.product.findUniqueOrThrow({ where: { id: secondaryProduct } })).stock).toBe(stockBefore);

      const subOrders = await db.subOrder.findMany({ where: { masterOrderId: id }, select: { id: true, pointDiscount: true } });
      const expectedRefund = allocateSpentPoints(
        subOrders.map(({ id: subOrderId, pointDiscount }) => ({ id: subOrderId, pointDiscount: Number(pointDiscount) })),
      ).get(shopB.id)!;
      const ledger = await db.greenPointTransaction.findMany({
        where: { masterOrderId: id },
        orderBy: { createdAt: 'asc' },
        select: { type: true, points: true, idempotencyKey: true },
      });
      expect(ledger).toEqual(
        expect.arrayContaining([
          { type: 'SPEND', points: -100, idempotencyKey: `spend:${id}` },
          { type: 'EARN', points: expect.any(Number), idempotencyKey: `earn:${shopA.id}` },
          ...(expectedRefund ? [{ type: 'REFUND', points: expectedRefund, idempotencyKey: `refund:${shopB.id}` }] : []),
        ]),
      );
      const history = (await api('get', '/me/green-points', buyer.token).expect(200)).body.data;
      const account = await db.greenPointAccount.findUniqueOrThrow({ where: { userId: buyer.id } });
      expect(history.balance).toBe(account.balance.toString());
      expect(history.items.length).toBe(ledger.length);

      const refund = await db.refund.findUniqueOrThrow({ where: { subOrderId: shopB.id } });
      expect(refund).toMatchObject({ status: 'PENDING', reason: 'Đặt nhầm sản phẩm' });
      const cancelledSubOrder = await db.subOrder.findUniqueOrThrow({ where: { id: shopB.id } });
      expect(refund.amount.toString()).toBe(cancelledSubOrder.grandTotal.toString());
      await api('get', '/refunds?status=PENDING', staff).expect(403);
      const pendingRefunds = (await api('get', '/refunds?status=PENDING', admin).expect(200)).body.data.items;
      expect(pendingRefunds.map((item: { id: string }) => item.id)).toContain(refund.id);
      await api('patch', `/refunds/${refund.id}/complete`, admin).send({ note: 'Đã hoàn thủ công (demo)' }).expect(200);
      await api('patch', `/refunds/${refund.id}/complete`, admin).send({}).expect(200);
      const detail = (await api('get', `/orders/${id}`, buyer.token).expect(200)).body.data;
      expect(detail.subOrders.find((subOrder: { id: string }) => subOrder.id === shopB.id).refund).toMatchObject({
        status: 'COMPLETED',
      });
      expect(await db.auditLog.count({ where: { action: 'REFUND_COMPLETED', entityId: refund.id } })).toBe(1);
    });
  });

  describe('GS-01: Seller sửa sản phẩm đang bán không làm tồn kho tăng lại', () => {
    let productId: string;
    const edit = (body: Record<string, unknown>) => api('patch', `/seller/products/${productId}`, seller).send(body);
    const state = () =>
      db.product.findUniqueOrThrow({ where: { id: productId }, select: { stock: true, description: true } });
    const updates = () => db.auditLog.count({ where: { entityId: productId, action: 'PRODUCT_UPDATE' } });

    beforeAll(async () => {
      // Seller mở form khi tồn 10, rồi khách đặt 2 (COD) nên kho còn 8.
      productId = (
        await db.product.create({
          data: { name: 'Sản phẩm GS-01', shopId: shopIds[0], price: 100_000, stock: 10, description: 'Mô tả cũ', status: 'ACTIVE' },
        })
      ).id;
      const buyer = await createUser('CUSTOMER');
      await api('post', '/cart/items', buyer.token).send({ productId, quantity: 2 }).expect(201);
      await api('post', '/checkout', buyer.token)
        .send({ paymentMethod: 'COD', requestId: randomUUID(), expectedTotal: 220_000, address })
        .expect(201);
      expect(await state()).toEqual({ stock: 8, description: 'Mô tả cũ' });
    });

    it('form chỉ gửi mô tả đã sửa → mô tả đổi, tồn giữ 8', async () => {
      await edit({ description: 'Mô tả mới' }).expect(200);
      expect(await state()).toEqual({ stock: 8, description: 'Mô tả mới' });
      expect(await updates()).toBe(1);
    });

    it('sửa tồn theo số lúc mở form (10) sau khi đã bán → 409 nêu tồn hiện tại, không ghi trường nào', async () => {
      const res = await edit({ description: 'Không được lưu', stock: 12, expectedStock: 10 }).expect(409);
      expect(res.body.message).toContain('hiện còn 8');
      expect(await state()).toEqual({ stock: 8, description: 'Mô tả mới' });
      expect(await updates()).toBe(1);
    });

    it('hai lần sửa tồn đồng thời cùng expectedStock → một lần lưu, lần sau nhận 409', async () => {
      const results = await Promise.all([edit({ stock: 20, expectedStock: 8 }), edit({ stock: 30, expectedStock: 8 })]);
      expect(results.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);
      const saved = results.find(({ status }) => status === 200)!.body.data.stock as number;
      expect([20, 30]).toContain(saved);
      expect((await state()).stock).toBe(saved);
      expect(await updates()).toBe(2);
    });
  });

  /** Shop ACTIVE của Seller E2E kèm một sản phẩm đang bán; afterAll dọn theo shopIds. */
  async function shopWithProduct(name: string, price: number, shippingFee: number) {
    const shop = await db.shop.create({
      data: { name, slug: `e2e-checkout-${run}-${name.toLowerCase()}`, status: 'ACTIVE', ownerId: sellerId, shippingFee },
    });
    shopIds.push(shop.id);
    const product = await db.product.create({
      data: { name: `Sản phẩm ${name}`, shopId: shop.id, price, stock: 10, description: 'E2E', status: 'ACTIVE' },
    });
    return product.id;
  }

  /** Khách mới đặt COD mỗi sản phẩm một cái (mỗi sản phẩm thuộc một shop → một đơn con). */
  async function placeCodOrder(productIds: string[], expectedTotal: number) {
    const buyer = await createUser('CUSTOMER');
    for (const productId of productIds) {
      await api('post', '/cart/items', buyer.token).send({ productId, quantity: 1 }).expect(201);
    }
    const { body } = await api('post', '/checkout', buyer.token)
      .send({ paymentMethod: 'COD', requestId: randomUUID(), expectedTotal, address })
      .expect(201);
    return { id: body.data.id as string, buyer };
  }

  describe('GS-02: đơn COD hủy một shop trả số còn phải thu cho khách và quản trị', () => {
    let order: Awaited<ReturnType<typeof placeCodOrder>>;
    const collectible = (payment: { amount?: string } | null) => Number(payment?.amount);

    beforeAll(async () => {
      // 80.000 + 20.000 phí giao = 100.000 ₫ và 50.000 + 10.000 = 60.000 ₫ → tổng ban đầu 160.000 ₫.
      const kept = await shopWithProduct('GS02-Giu', 80_000, 20_000);
      const dropped = await shopWithProduct('GS02-Huy', 50_000, 10_000);
      order = await placeCodOrder([kept, dropped], 160_000);
      const target = await db.subOrder.findFirstOrThrow({
        where: { masterOrderId: order.id, items: { some: { productId: dropped } } },
      });
      expect(Number(target.grandTotal)).toBe(60_000);
      await api('post', `/orders/${order.id}/sub-orders/${target.id}/cancel`, order.buyer.token)
        .send({ reason: 'Không cần món của shop thứ hai' })
        .expect(200);
    });

    it('khách: chi tiết và danh sách giữ tổng ban đầu 160.000 ₫ và trả số còn thu 100.000 ₫', async () => {
      const detail = (await api('get', `/orders/${order.id}`, order.buyer.token).expect(200)).body.data;
      expect(Number(detail.grandTotal)).toBe(160_000);
      expect(detail.payment).toMatchObject({ method: 'COD', status: 'PENDING' });
      expect(collectible(detail.payment)).toBe(100_000);

      const { items } = (await api('get', '/orders', order.buyer.token).expect(200)).body.data;
      expect(items).toHaveLength(1);
      expect(Number(items[0].grandTotal)).toBe(160_000);
      expect(collectible(items[0].payment)).toBe(100_000);
    });

    it('quản trị: tra cứu và chi tiết trả cùng số còn thu 100.000 ₫', async () => {
      for (const token of [admin, staff]) {
        const { items } = (await api('get', '/orders/manage', token).query({ search: order.id }).expect(200)).body.data;
        expect(items).toHaveLength(1);
        expect(Number(items[0].grandTotal)).toBe(160_000);
        expect(collectible(items[0].payment)).toBe(100_000);

        const detail = (await api('get', `/orders/manage/${order.id}`, token).expect(200)).body.data;
        expect(Number(detail.grandTotal)).toBe(160_000);
        expect(collectible(detail.payment)).toBe(100_000);
      }
    });
  });

  describe('GS-03: hủy hết đơn con COD có đơn con 0 ₫, theo cả hai thứ tự', () => {
    let paidProduct: string;
    let freeProduct: string;

    beforeAll(async () => {
      // Shop có phí: 30.000 + 10.000 phí giao = 40.000 ₫. Shop còn lại: giá 0, phí giao 0 → đơn con 0 ₫.
      paidProduct = await shopWithProduct('GS03-Co-phi', 30_000, 10_000);
      freeProduct = await shopWithProduct('GS03-Mien-phi', 0, 0);
    });

    it.each([
      ['đơn con có phí trước, đơn con 0 ₫ sau', true],
      ['đơn con 0 ₫ trước, đơn con có phí sau', false],
    ] as const)('%s → payment CANCELLED, còn thu 0, lịch sử ghi đúng một lần', async (_, paidFirst) => {
      const { id, buyer } = await placeCodOrder([paidProduct, freeProduct], 40_000);
      const children = await db.subOrder.findMany({
        where: { masterOrderId: id },
        select: { id: true, grandTotal: true, items: { select: { productId: true } } },
      });
      const paid = children.find(({ items }) => items[0].productId === paidProduct)!;
      const free = children.find(({ items }) => items[0].productId === freeProduct)!;
      expect([Number(paid.grandTotal), Number(free.grandTotal)]).toEqual([40_000, 0]);

      for (const child of paidFirst ? [paid, free] : [free, paid]) {
        await api('post', `/orders/${id}/sub-orders/${child.id}/cancel`, buyer.token)
          .send({ reason: 'Kiểm tra hủy đơn con GS-03' })
          .expect(200);
      }

      const order = await db.masterOrder.findUniqueOrThrow({
        where: { id },
        include: {
          payment: { include: { events: { orderBy: { id: 'asc' } } } },
          subOrders: { include: { history: { where: { status: 'CANCELLED' } } } },
        },
      });
      expect(order.status).toBe('CANCELLED');
      expect(order.payment).toMatchObject({ method: 'COD', status: 'CANCELLED', resolvedAt: expect.any(Date) });
      expect(order.payment?.amount.toString()).toBe('0');
      expect(order.payment?.events.map(({ status }) => status)).toEqual(['PENDING', 'CANCELLED']);
      expect(order.subOrders.map(({ history }) => history.length)).toEqual([1, 1]);
      // Khách mở lại đơn: hết số phải thu (trường amount từ GS-02).
      const detail = (await api('get', `/orders/${id}`, buyer.token).expect(200)).body.data;
      expect(detail).toMatchObject({ status: 'CANCELLED', payment: { status: 'CANCELLED', amount: '0' } });
    });
  });

  describe('GS-05: thanh toán lại đọc địa chỉ và bao bì của đơn trước qua API tài khoản', () => {
    it('MOCK thất bại → API đơn của khách trả địa chỉ B nhập tay và bao bì đã chọn; báo giá lại khớp CO2e và tổng', async () => {
      const buyer = await createUser('CUSTOMER');
      // Sổ địa chỉ chỉ có A; lần đặt đầu dùng địa chỉ B nhập tay, giao xanh và túi tái sử dụng.
      await api('post', '/addresses', buyer.token).send(address).expect(201);
      const addressB = {
        recipientName: 'Người nhận B',
        phone: '0912345678',
        province: 'Hà Nội',
        ward: 'Phường Láng',
        addressLine: '12 Chùa Láng',
      };
      const item = (await api('post', '/cart/items', buyer.token).send({ productId: primaryProduct, quantity: 1 }).expect(201))
        .body.data.id as string;
      const reusable = await db.packagingOption.findUniqueOrThrow({ where: { code: 'REUSABLE_BAG' } });
      const choices = {
        cartItemIds: [item],
        province: addressB.province,
        shippingSelections: [{ shopId: shopIds[0], method: 'GREEN' }],
        packagingSelections: [{ shopId: shopIds[0], packagingOptionId: reusable.id }],
      };
      const first = (await api('post', '/checkout/quote', buyer.token).send(choices).expect(201)).body.data;
      const id = (
        await api('post', '/checkout', buyer.token)
          .send({ ...choices, paymentMethod: 'MOCK', requestId: randomUUID(), expectedTotal: first.grandTotal, address: addressB })
          .expect(201)
      ).body.data.id as string;
      await api('post', `/payments/${id}/mock-result`, buyer.token).send({ outcome: 'FAILED' }).expect(201);

      // Link thử lại chỉ mang mã đơn; checkout đọc đơn bằng API của chính khách (người khác → 404).
      await api('get', `/orders/${id}`, otherCustomer).expect(404);
      const previous = (await api('get', `/orders/${id}`, buyer.token).expect(200)).body.data;
      expect(previous).toMatchObject({ status: 'CANCELLED', payment: { status: 'FAILED' }, ...addressB });
      const [subOrder] = previous.subOrders;
      expect(subOrder).toMatchObject({ shopId: shopIds[0], shippingMethod: 'GREEN', packagingOptionId: reusable.id });
      expect(subOrder.items[0].sourceCartItemId).toBe(item);

      const again = (
        await api('post', '/checkout/quote', buyer.token)
          .send({
            cartItemIds: [subOrder.items[0].sourceCartItemId],
            province: previous.province,
            shippingSelections: [{ shopId: subOrder.shopId, method: subOrder.shippingMethod }],
            packagingSelections: [{ shopId: subOrder.shopId, packagingOptionId: subOrder.packagingOptionId }],
          })
          .expect(201)
      ).body.data;
      expect(again.grandTotal).toBe(first.grandTotal);
      expect(again.carbon).toEqual(first.carbon);
      expect(again.shops[0].carbon).toMatchObject({ shippingMethod: 'GREEN', packagingCode: 'REUSABLE_BAG' });
    });
  });

  describe('COD-01: đơn COD chỉ còn đơn con 0 ₫ giao xong không kẹt ở "Chờ đối soát"', () => {
    it('hủy đơn con có phí, giao đơn con 0 ₫ → payment SUCCEEDED (không cần thu), không vào hàng đối soát', async () => {
      // 30.000 + 10.000 phí giao = 40.000 ₫ ở một shop; shop còn lại giá 0, phí giao 0.
      const paidProduct = await shopWithProduct('COD01-Co-phi', 30_000, 10_000);
      const freeProduct = await shopWithProduct('COD01-Mien-phi', 0, 0);
      const { id, buyer } = await placeCodOrder([paidProduct, freeProduct], 40_000);
      const children = await db.subOrder.findMany({
        where: { masterOrderId: id },
        select: { id: true, items: { select: { productId: true } } },
      });
      const paid = children.find(({ items }) => items[0].productId === paidProduct)!;
      const free = children.find(({ items }) => items[0].productId === freeProduct)!;
      await api('post', `/orders/${id}/sub-orders/${paid.id}/cancel`, buyer.token)
        .send({ reason: 'Chỉ giữ món miễn phí' })
        .expect(200);

      const move = (token: string, expectedStatus: string, status: string) =>
        api('patch', `/shipments/${free.id}/status`, token).send({ expectedStatus, status }).expect(200);
      await move(seller, 'PROCESSING', 'READY');
      await move(staff, 'READY', 'IN_TRANSIT');
      await move(staff, 'IN_TRANSIT', 'OUT_FOR_DELIVERY');
      await move(staff, 'OUT_FOR_DELIVERY', 'DELIVERED');

      const detail = (await api('get', `/orders/${id}`, buyer.token).expect(200)).body.data;
      expect(detail.status).toBe('COMPLETED');
      expect(Number(detail.grandTotal)).toBe(40_000);
      // Không còn tiền để thu → giống đơn 0 ₫ lúc đặt: SUCCEEDED ngay, không phải chờ đối soát.
      expect(detail.payment).toMatchObject({
        method: 'COD',
        status: 'SUCCEEDED',
        amount: '0',
        resolvedAt: expect.any(String),
        codReconciledAt: null,
      });
      const events = await db.paymentEvent.findMany({
        where: { payment: { masterOrderId: id } },
        orderBy: { id: 'asc' },
      });
      expect(events.map(({ status }) => status)).toEqual(['PENDING', 'SUCCEEDED']);

      const listed = async (status: 'PENDING_MANUAL_RECONCILIATION' | 'SUCCEEDED') =>
        ((await api('get', `/payments/manage?status=${status}`, admin).expect(200)).body.data.items as {
          masterOrderId: string;
        }[]).some((payment) => payment.masterOrderId === id);
      expect(await listed('PENDING_MANUAL_RECONCILIATION')).toBe(false);
      expect(await listed('SUCCEEDED')).toBe(true);
      // Không có tiền thu hộ nên cũng không có gì để đối soát.
      await api('post', `/payments/${id}/reconcile-cod`, admin).expect(409);
    });

    it('migration dữ liệu: payment đã kẹt (COD, còn thu 0 ₫, chờ đối soát) → SUCCEEDED; đơn còn tiền thu giữ nguyên', async () => {
      const product = await shopWithProduct('COD01-Du-lieu-cu', 30_000, 10_000);
      // Dữ liệu tạo trước bản sửa: đơn hoàn tất, payment kẹt ở chờ đối soát với số còn thu 0 ₫.
      const stuck = await placeCodOrder([product], 40_000);
      // Đối chứng: đơn hoàn tất còn 40.000 ₫ thu hộ, đang chờ đối soát đúng nghĩa.
      const awaiting = await placeCodOrder([product], 40_000);
      for (const [order, amount] of [[stuck, 0], [awaiting, 40_000]] as const) {
        await db.masterOrder.update({ where: { id: order.id }, data: { status: 'COMPLETED' } });
        await db.payment.update({
          where: { masterOrderId: order.id },
          data: { status: 'PENDING_MANUAL_RECONCILIATION', amount },
        });
      }

      const sql = readFileSync(
        join(__dirname, '../../prisma/migrations/20261215090000_cod_zero_amount_settlement/migration.sql'),
        'utf8',
      );
      const statements = sql.replace(/^--.*$/gm, '').split(';').map((part) => part.trim()).filter(Boolean);
      // Chạy hai lần: lần sau không được thêm gì (chỉ chọn dòng còn ở trạng thái kẹt).
      for (let run = 0; run < 2; run++) {
        for (const statement of statements) await db.$executeRawUnsafe(statement);
      }

      const payment = (orderId: string) =>
        db.payment.findUniqueOrThrow({
          where: { masterOrderId: orderId },
          include: { events: { orderBy: { id: 'asc' } } },
        });
      const settled = await payment(stuck.id);
      expect(settled).toMatchObject({ status: 'SUCCEEDED', resolvedAt: expect.any(Date), codReconciledAt: null });
      expect(settled.events.map(({ status }) => status)).toEqual(['PENDING', 'SUCCEEDED']);
      const untouched = await payment(awaiting.id);
      expect(untouched).toMatchObject({
        status: 'PENDING_MANUAL_RECONCILIATION',
        resolvedAt: null,
        codReconciledAt: null,
      });
      expect(untouched.events.map(({ status }) => status)).toEqual(['PENDING']);
      // Khách mở lại đơn: hết kẹt, không còn tiền phải thu.
      const detail = (await api('get', `/orders/${stuck.id}`, stuck.buyer.token).expect(200)).body.data;
      expect(detail.payment).toMatchObject({ status: 'SUCCEEDED', amount: '0', codReconciledAt: null });
    });
  });
});
