import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { MailMessage } from '../../mail/mail.service';

/** Mã xác thực có hiệu lực 10 phút kể từ lần gửi gần nhất. */
export const CODE_TTL_MS = 10 * 60_000;
/** Chờ tối thiểu giữa hai lần gửi mã của cùng một lần đăng ký. */
export const RESEND_COOLDOWN_MS = 60_000;
/** Số lần nhập sai cho mỗi mã; hết lượt phải gửi mã mới. */
export const MAX_FAILED_ATTEMPTS = 5;
/** Thông tin đăng ký chờ xác thực được giữ 1 giờ, sau đó phải đăng ký lại. */
export const PENDING_TTL_MS = 60 * 60_000;
/** Số email mã tối đa gửi tới một địa chỉ trong PENDING_TTL_MS (tránh bị lợi dụng để spam hộp thư người khác). */
export const MAX_SENDS_PER_EMAIL = 5;

export const VERIFICATION_CODE_REGEX = /^\d{6}$/;

export function generateVerificationCode(): string {
  return String(randomInt(1_000_000)).padStart(6, '0');
}

/** Chỉ lưu HMAC của mã, gắn với đúng lần đăng ký: lộ CSDL cũng không dò ngược được mã 6 số khi thiếu khóa. */
export function hashVerificationCode(key: string, registrationId: string, code: string): string {
  return createHmac('sha256', key).update(`email-verification:${registrationId}:${code}`).digest('hex');
}

export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function verificationEmail(to: string, fullName: string, code: string): MailMessage {
  const minutes = CODE_TTL_MS / 60_000;
  const ignore = 'Nếu bạn không đăng ký tài khoản Green Shopping, hãy bỏ qua email này. Không chia sẻ mã cho bất kỳ ai.';
  return {
    to,
    subject: 'Mã xác thực đăng ký Green Shopping',
    text: [
      `Xin chào ${fullName},`,
      `Mã xác thực đăng ký tài khoản của bạn là: ${code}`,
      `Mã có hiệu lực trong ${minutes} phút.`,
      ignore,
    ].join('\n\n'),
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111827">
  <h1 style="font-size:20px;color:#14532d">Green Shopping</h1>
  <p>Xin chào ${escapeHtml(fullName)},</p>
  <p>Mã xác thực đăng ký tài khoản của bạn là:</p>
  <p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#14532d;margin:16px 0">${code}</p>
  <p>Mã có hiệu lực trong ${minutes} phút.</p>
  <p style="font-size:12px;color:#6b7280">${ignore}</p>
</div>`,
  };
}
