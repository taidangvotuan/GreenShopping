import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { validateEnv } from '../../src/common/config/env.validation';
import { VnpaySandboxAdapter } from '../../src/modules/payment-refund/payments/vnpay-sandbox.adapter';

const ORDER_ID = '8e376dfd-8d0b-4d6c-9e71-c0e2d822bcdf';
const TXN_REF = '8e376dfd8d0b4d6c9e71c0e2d822bcdf';
const SECRET = 'test_only_vnpay_checksum_key_0001';
const RETURN_URL = 'http://localhost:3001/api/payments/vnpay/return';
const env = {
  NODE_ENV: 'test',
  DATABASE_URL: 'mysql://green_app:pw@db.internal:3306/green_shopping_test',
  JWT_ACCESS_SECRET: 'unit_test_jwt_secret_only_0001',
  PASSWORD_SALT: 'unit_test_password_salt_only_0001',
  FRONTEND_URL: 'https://shop.example.test',
  VNPAY_SANDBOX_ENABLED: 'true',
  VNPAY_SANDBOX_TMN_CODE: 'DEMO2026',
  VNPAY_SANDBOX_HASH_SECRET: SECRET,
  VNPAY_SANDBOX_RETURN_URL: RETURN_URL,
};

const payment = {
  orderId: ORDER_ID,
  amount: '125000',
  createdAt: new Date('2026-12-05T17:25:03.123Z'),
  expiresAt: new Date('2026-12-05T17:40:03.123Z'),
  ipAddress: '127.0.0.1',
};

function adapter(overrides: Record<string, unknown> = {}) {
  return new VnpaySandboxAdapter(new ConfigService(validateEnv({ ...env, ...overrides })));
}

function callback(overrides: Record<string, string> = {}) {
  const params = {
    vnp_TxnRef: TXN_REF,
    vnp_Amount: '12500000',
    vnp_TmnCode: env.VNPAY_SANDBOX_TMN_CODE,
    vnp_ResponseCode: '00',
    vnp_TransactionStatus: '00',
    vnp_TransactionNo: '246810',
    vnp_OrderInfo: 'Thanh toan don hang: 125000 VND',
    ...overrides,
  };
  const query = new URLSearchParams(params);
  query.sort();
  return {
    ...params,
    vnp_SecureHash: createHmac('sha512', SECRET).update(query.toString()).digest('hex'),
  };
}

describe('VNPAY Sandbox', () => {
  it('uses a sorted signed checkout URL and converts money and times to VNPAY units', () => {
    const result = new URL(adapter().createPaymentUrl(payment));
    const expectedParams = new URLSearchParams({
      vnp_Amount: '12500000',
      vnp_Command: 'pay',
      vnp_CreateDate: '20261206002503',
      vnp_CurrCode: 'VND',
      vnp_ExpireDate: '20261206004003',
      vnp_IpAddr: '127.0.0.1',
      vnp_Locale: 'vn',
      vnp_OrderInfo: `Thanh toan don hang ${TXN_REF}`,
      vnp_OrderType: 'other',
      vnp_ReturnUrl: RETURN_URL,
      vnp_TmnCode: env.VNPAY_SANDBOX_TMN_CODE,
      vnp_TxnRef: TXN_REF,
      vnp_Version: '2.1.0',
    });
    const signature = createHmac('sha512', SECRET).update(expectedParams.toString()).digest('hex');
    expect(result.href).toBe(
      `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?${expectedParams}&vnp_SecureHash=${signature}`,
    );
  });

  it.each(['0', '4999', '1000000001', '1.25', '05000'])(
    'rejects an invalid payment amount %s',
    (amount) => expect(() => adapter().createPaymentUrl({ ...payment, amount })).toThrow(/số tiền/),
  );

  it('verifies a signed callback independently of parameter order', () => {
    expect(adapter().verifyCallback(callback())).toEqual({
      orderId: ORDER_ID, amount: '125000', outcome: 'SUCCEEDED', transactionNo: '246810',
    });
  });

  it('rejects mismatched signatures, merchants, references, money and repeated fields', () => {
    const valid = callback();
    const client = adapter();
    expect(client.verifyCallback({ ...valid, vnp_Amount: '12500100' })).toBeNull();
    expect(client.verifyCallback({ ...valid, vnp_SecureHash: 'ab' })).toBeNull();
    expect(client.verifyCallback({ ...valid, vnp_TxnRef: [TXN_REF, TXN_REF] })).toBeNull();
    expect(client.verifyCallback({ ...valid, vnp_SecureHash: [valid.vnp_SecureHash] })).toBeNull();
    expect(client.verifyCallback(callback({ vnp_TmnCode: 'OTHER123' }))).toBeNull();
    expect(client.verifyCallback(callback({ vnp_TxnRef: 'merchant-reference' }))).toBeNull();
    expect(client.verifyCallback(callback({ vnp_Amount: '12500001' }))).toBeNull();
    expect(client.verifyCallback(callback({ vnp_Amount: '100000000100' }))).toBeNull();
  });

  it.each([
    { code: '24', status: '02', outcome: 'CANCELLED' },
    { code: '51', status: '02', outcome: 'FAILED' },
    { code: '07', status: '07', outcome: null },
    { code: '07', status: '02', outcome: null },
    { code: '99', status: '02', outcome: null },
    { code: '00', status: '01', outcome: null },
    { code: '00', status: '04', outcome: null },
  ])('handles provider codes $code/$status as $outcome', ({ code, status, outcome }) => {
    expect(adapter().verifyCallback(callback({
      vnp_ResponseCode: code, vnp_TransactionStatus: status,
    }))?.outcome).toBe(outcome);
  });

  it('redirects browsers to the configured storefront without trusting a query redirect', () => {
    expect(adapter().homeUrl()).toBe('https://shop.example.test/');
    expect(adapter().resultUrl(ORDER_ID)).toBe(
      `https://shop.example.test/checkout/result?order=${ORDER_ID}&vnpayReturn=1`,
    );
    expect(adapter().resultUrl()).toBe('https://shop.example.test/orders');
  });

  it('is disabled by default and requires dedicated merchant configuration in dev/test', () => {
    const disabled = adapter({ VNPAY_SANDBOX_ENABLED: undefined });
    expect(disabled.enabled).toBe(false);
    expect(disabled.verifyCallback(callback())).toBeNull();
    expect(() => disabled.createPaymentUrl(payment)).toThrow(/đang tắt/);
    expect(() => adapter({ NODE_ENV: 'production' })).toThrow(/VNPAY_SANDBOX_ENABLED/);
    expect(() => adapter({ VNPAY_SANDBOX_TMN_CODE: 'ABC' })).toThrow(/VNPAY_SANDBOX_TMN_CODE/);
    expect(() => adapter({ VNPAY_SANDBOX_HASH_SECRET: '' })).toThrow(/VNPAY_SANDBOX_HASH_SECRET/);
    expect(() => adapter({
      VNPAY_SANDBOX_RETURN_URL: 'http://host.example.test/api/payments/vnpay/return',
    })).toThrow(/VNPAY_SANDBOX_RETURN_URL/);
    expect(() => adapter({
      VNPAY_SANDBOX_RETURN_URL: 'https://host.example.test/api/payments/vnpay/ipn',
    })).toThrow(/VNPAY_SANDBOX_RETURN_URL/);
    expect(adapter({
      VNPAY_SANDBOX_RETURN_URL: 'https://host.example.test/api/payments/vnpay/return',
    }).enabled).toBe(true);
  });
});
