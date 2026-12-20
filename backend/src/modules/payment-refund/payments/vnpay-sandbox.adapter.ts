import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const PAYMENT_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TXN_REF_PATTERN = /^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/;
const DECLINED_CODES = new Set(['09', '10', '11', '12', '13', '51', '65', '75', '79']);

export const VNPAY_MIN_AMOUNT = 5_000;
export const VNPAY_MAX_AMOUNT = 1_000_000_000;

interface PaymentUrlInput {
  orderId: string;
  amount: string;
  createdAt: Date;
  expiresAt: Date;
  ipAddress: string;
}

export interface VnpayCallback {
  orderId: string;
  amount: string;
  outcome: 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | null;
  transactionNo: string | null;
}

function gatewayDate(date: Date): string {
  return new Date(date.getTime() + 7 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace(/\D/g, '');
}

// VNPAY 2.1.0 signs the sorted, percent-encoded query, including spaces represented by "+".
function canonicalQuery(params: Record<string, string>): string {
  const encode = (value: string) => encodeURIComponent(value).replace(/%20/g, '+');
  return Object.keys(params).sort().map((key) => `${encode(key)}=${encode(params[key])}`).join('&');
}

function scaledAmount(amount: string): string | null {
  if (!/^[1-9]\d{0,9}$/.test(amount)) return null;
  const value = Number(amount);
  return value >= VNPAY_MIN_AMOUNT && value <= VNPAY_MAX_AMOUNT ? `${amount}00` : null;
}

function terminalOutcome(
  code: string,
  transactionStatus: string,
  transactionNo: string | null,
): VnpayCallback['outcome'] {
  if (code === '00' && transactionStatus === '00' && transactionNo) return 'SUCCEEDED';
  // Other transaction statuses can indicate unfinished charges or a fraud review.
  if (transactionStatus !== '02') return null;
  if (code === '24') return 'CANCELLED';
  return DECLINED_CODES.has(code) ? 'FAILED' : null;
}

@Injectable()
export class VnpaySandboxAdapter {
  readonly enabled: boolean;
  private readonly tmnCode: string;
  private readonly secret: string;
  private readonly returnUrl: string;
  private readonly frontendUrl: string;

  constructor(config: ConfigService) {
    this.enabled =
      config.get<boolean>('VNPAY_SANDBOX_ENABLED') === true &&
      config.get<string>('NODE_ENV') !== 'production';
    this.tmnCode = config.get<string>('VNPAY_SANDBOX_TMN_CODE') ?? '';
    this.secret = config.get<string>('VNPAY_SANDBOX_HASH_SECRET') ?? '';
    this.returnUrl = config.get<string>('VNPAY_SANDBOX_RETURN_URL') ?? '';
    this.frontendUrl = config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
  }

  createPaymentUrl({ orderId, amount, createdAt, expiresAt, ipAddress }: PaymentUrlInput): string {
    if (!this.enabled) throw new ServiceUnavailableException('VNPAY Sandbox đang tắt.');
    const gatewayAmount = scaledAmount(amount);
    if (!gatewayAmount || !UUID_PATTERN.test(orderId)) {
      throw new BadRequestException('Mã đơn hoặc số tiền thanh toán VNPAY không hợp lệ.');
    }
    const reference = orderId.toLowerCase().replaceAll('-', '');
    const query = canonicalQuery({
      vnp_Amount: gatewayAmount,
      vnp_Command: 'pay',
      vnp_CreateDate: gatewayDate(createdAt),
      vnp_CurrCode: 'VND',
      vnp_ExpireDate: gatewayDate(expiresAt),
      vnp_IpAddr: isIP(ipAddress) ? ipAddress : '127.0.0.1',
      vnp_Locale: 'vn',
      vnp_OrderInfo: `Thanh toan don hang ${reference}`,
      vnp_OrderType: 'other',
      vnp_ReturnUrl: this.returnUrl,
      vnp_TmnCode: this.tmnCode,
      vnp_TxnRef: reference,
      vnp_Version: '2.1.0',
    });
    return `${PAYMENT_URL}?${query}&vnp_SecureHash=${this.sign(query).toString('hex')}`;
  }

  verifyCallback(query: Record<string, unknown>): VnpayCallback | null {
    if (!this.enabled) return null;

    const signature = query.vnp_SecureHash;
    if (typeof signature !== 'string' || !/^[0-9a-f]{128}$/i.test(signature)) return null;

    // Express parses repeated query fields as arrays. Reject ambiguity before calculating the HMAC.
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(query)) {
      if (!key.startsWith('vnp_')) continue;
      if (!/^vnp_[A-Za-z0-9_]+$/.test(key) || typeof value !== 'string') return null;
      if (key === 'vnp_SecureHash' || key === 'vnp_SecureHashType') continue;
      params[key] = value;
    }

    if (!timingSafeEqual(this.sign(canonicalQuery(params)), Buffer.from(signature, 'hex'))) return null;
    if (params.vnp_TmnCode !== this.tmnCode) return null;
    if (params.vnp_Command !== undefined && params.vnp_Command !== 'pay') return null;
    if (params.vnp_CurrCode !== undefined && params.vnp_CurrCode !== 'VND') return null;

    const reference = TXN_REF_PATTERN.exec(params.vnp_TxnRef ?? '');
    const gatewayAmount = params.vnp_Amount ?? '';
    const amount = gatewayAmount.slice(0, -2);
    if (!reference || !gatewayAmount || scaledAmount(amount) !== gatewayAmount) return null;

    const code = params.vnp_ResponseCode ?? '';
    const transactionStatus = params.vnp_TransactionStatus ?? '';
    if (!/^\d{2}$/.test(code) || !/^\d{2}$/.test(transactionStatus)) return null;
    const transactionNo = /^[1-9]\d{0,14}$/.test(params.vnp_TransactionNo ?? '')
      ? params.vnp_TransactionNo
      : null;

    return {
      orderId: reference.slice(1).join('-'),
      amount,
      outcome: terminalOutcome(code, transactionStatus, transactionNo),
      transactionNo,
    };
  }

  homeUrl(): string {
    return new URL('/', this.frontendUrl).toString();
  }

  resultUrl(orderId?: string): string {
    const url = new URL(orderId ? '/checkout/result' : '/orders', this.frontendUrl);
    if (orderId) {
      url.searchParams.set('order', orderId);
      url.searchParams.set('vnpayReturn', '1');
    }
    return url.toString();
  }

  private sign(query: string): Buffer {
    return createHmac('sha512', this.secret).update(query, 'utf8').digest();
  }
}
