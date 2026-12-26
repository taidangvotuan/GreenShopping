import { Logger } from '@nestjs/common';
import { z } from 'zod';

/** BM-01: độ dài tối thiểu của JWT_ACCESS_SECRET khi NODE_ENV=production. */
export const MIN_PRODUCTION_JWT_SECRET_LENGTH = 32;

/** BM-03: access token ngắn hạn (logout thu hồi ngay qua bảng revoked_token). */
export const DEFAULT_ACCESS_TOKEN_TTL = '30m';

/** Cú pháp thời hạn token được chấp nhận: số nguyên dương + s | m | h | d (vd. 15m, 1h). */
const TOKEN_TTL_REGEX = /^[1-9]\d*[smhd]$/;
const STAGING_MOBILE_REGEX = /^(?:0|\+?84)\d{9}$/;
const STAGING_SERVICE_REGEX = /^[A-Z0-9]+(?:-[A-Z0-9]+)+$/;

function isVnpayReturnUrl(value: string): boolean {
  if (value.length > 255) return false;
  const url = URL.parse(value);
  if (!url || url.username || url.password || url.search || url.hash) return false;
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return (
    (url.protocol === 'https:' || (isLoopback && url.protocol === 'http:')) &&
    url.pathname === '/api/payments/vnpay/return'
  );
}

/**
 * Giá trị mẫu/dễ đoán bị cấm ở production (so sánh không phân biệt hoa thường),
 * gồm cả giá trị đang có trong backend/.env.example.
 */
const WEAK_JWT_SECRETS = new Set([
  'change_me_access_secret',
  'change_me_refresh_secret',
  'secret',
  'changeme',
  'change_me',
  'jwt_secret',
  'jwtsecret',
  'jwt-secret',
  'your_jwt_secret',
  'your-jwt-secret',
  'your_secret',
  'mysecret',
  'secretkey',
  'secret_key',
  'supersecret',
  'password',
  'default',
  'test',
  'dev',
  'development',
  'greenshopping',
]);

/** Dấu hiệu chuỗi giữ chỗ chưa được thay bằng khóa thật. */
const PLACEHOLDER_PATTERN = /change[_-]?me|replace[_-]?me|your[_-]?(jwt[_-]?)?secret|example|placeholder/i;

/** Lý do JWT secret không đủ an toàn cho production (mảng rỗng = đạt). */
export function weakJwtSecretReasons(secret: string): string[] {
  const reasons: string[] = [];
  if (secret.length < MIN_PRODUCTION_JWT_SECRET_LENGTH) {
    reasons.push(`ngắn hơn ${MIN_PRODUCTION_JWT_SECRET_LENGTH} ký tự`);
  }
  if (WEAK_JWT_SECRETS.has(secret.trim().toLowerCase()) || PLACEHOLDER_PATTERN.test(secret)) {
    reasons.push('là giá trị mẫu hoặc dễ đoán');
  }
  if (new Set(secret).size < 10) {
    reasons.push('có quá ít ký tự khác nhau');
  }
  return reasons;
}

/**
 * Kiểm tra biến môi trường ngay khi khởi động (ConfigModule.forRoot({ validate })).
 * Thiếu/sai cấu hình → ứng dụng dừng sớm với thông báo rõ ràng thay vì lỗi lúc chạy.
 */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3001),
    FRONTEND_URL: z.string().url().default('http://localhost:3000'),

    DATABASE_URL: z
      .string()
      .startsWith('mysql://', 'DATABASE_URL phải là chuỗi kết nối MySQL (mysql://...)'),

    // Ở production còn phải qua weakJwtSecretReasons() (xem superRefine bên dưới)
    JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET cần tối thiểu 16 ký tự'),
    JWT_ACCESS_EXPIRES_IN: z
      .string()
      .trim()
      .regex(TOKEN_TTL_REGEX, 'JWT_ACCESS_EXPIRES_IN phải có dạng <số><s|m|h|d>, ví dụ 30m')
      .default(DEFAULT_ACCESS_TOKEN_TTL),

    // Muối của định dạng băm SHA-256 CŨ — chỉ còn dùng để xác minh và nâng cấp hash cũ sang bcrypt
    PASSWORD_SALT: z.string().min(16, 'PASSWORD_SALT cần tối thiểu 16 ký tự'),

    // NV-01: cổng thanh toán mô phỏng TẮT mặc định; chỉ bật tường minh cho dev/demo
    PAYMENT_MOCK_ENABLED: z
      .enum(['true', 'false'], { message: 'PAYMENT_MOCK_ENABLED chỉ nhận "true" hoặc "false"' })
      .optional()
      .transform((value) => value === 'true'),

    // Email xác thực đăng ký. Để trống cả nhóm khi phát triển → mã in ra log backend; production bắt buộc có
    SMTP_HOST: z.string().trim().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: z.string().trim().optional(),
    SMTP_PASS: z.string().trim().optional(),
    MAIL_FROM: z.string().trim().optional(),

    VNPAY_SANDBOX_ENABLED: z
      .enum(['true', 'false'], { message: 'VNPAY_SANDBOX_ENABLED chỉ nhận "true" hoặc "false"' })
      .optional()
      .transform((value) => value === 'true'),
    VNPAY_SANDBOX_TMN_CODE: z.string().trim().optional(),
    VNPAY_SANDBOX_HASH_SECRET: z.string().trim().optional(),
    VNPAY_SANDBOX_RETURN_URL: z.string().trim().optional(),

    AHAMOVE_STAGING_ENABLED: z
      .enum(['true', 'false'], { message: 'AHAMOVE_STAGING_ENABLED chỉ nhận "true" hoặc "false"' })
      .optional()
      .transform((value) => value === 'true'),
    AHAMOVE_STAGING_API_KEY: z.string().trim().optional(),
    AHAMOVE_STAGING_ACCOUNT_MOBILE: z.string().trim().optional(),
    AHAMOVE_STAGING_SERVICE_ID: z.string().trim().default('SGN-BIKE'),
    AHAMOVE_STAGING_PICKUP_ADDRESS: z.string().trim().optional(),
    AHAMOVE_STAGING_PICKUP_MOBILE: z.string().trim().optional(),
    AHAMOVE_STAGING_DROPOFF_ADDRESS: z.string().trim().optional(),
    AHAMOVE_STAGING_DROPOFF_MOBILE: z.string().trim().optional(),
    AHAMOVE_STAGING_WEBHOOK_TOKEN: z.string().trim().optional(),
  })
  .superRefine((env, ctx) => {
    const reasons = env.NODE_ENV === 'production' ? weakJwtSecretReasons(env.JWT_ACCESS_SECRET) : [];
    if (reasons.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: `không được dùng ở production: ${reasons.join(', ')}. Sinh khóa ngẫu nhiên ≥ ${MIN_PRODUCTION_JWT_SECRET_LENGTH} ký tự.`,
      });
    }

    const check = (key: keyof typeof env, valid: boolean, message: string) => {
      if (!valid) ctx.addIssue({ code: 'custom', path: [key], message });
    };

    if (env.NODE_ENV === 'production' || env.SMTP_HOST || env.SMTP_USER || env.SMTP_PASS) {
      for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'] as const) {
        check(key, !!env[key], 'cần điền đủ SMTP_HOST, SMTP_USER, SMTP_PASS để gửi email xác thực đăng ký');
      }
    }

    if (env.VNPAY_SANDBOX_ENABLED) {
      check('VNPAY_SANDBOX_ENABLED', env.NODE_ENV !== 'production', 'chỉ hỗ trợ development và test');
      check(
        'VNPAY_SANDBOX_TMN_CODE',
        /^[a-z0-9]{8}$/i.test(env.VNPAY_SANDBOX_TMN_CODE ?? ''),
        'cần mã website sandbox gồm 8 chữ cái hoặc chữ số',
      );
      check(
        'VNPAY_SANDBOX_HASH_SECRET',
        /^[!-~]{16,256}$/.test(env.VNPAY_SANDBOX_HASH_SECRET ?? ''),
        'cần khóa ký sandbox do VNPAY cấp',
      );
      check(
        'VNPAY_SANDBOX_RETURN_URL',
        isVnpayReturnUrl(env.VNPAY_SANDBOX_RETURN_URL ?? ''),
        'cần URL HTTPS hoặc HTTP loopback trỏ tới /api/payments/vnpay/return',
      );
      check('FRONTEND_URL', /^https?:\/\//i.test(env.FRONTEND_URL), 'cần URL HTTP hoặc HTTPS khi bật VNPAY');
    }

    if (!env.AHAMOVE_STAGING_ENABLED) return;
    if (env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['AHAMOVE_STAGING_ENABLED'],
        message: 'chỉ hỗ trợ development và test',
      });
      return;
    }

    check(
      'AHAMOVE_STAGING_API_KEY',
      /^sk_test_[!-~]+$/.test(env.AHAMOVE_STAGING_API_KEY ?? ''),
      'cần khóa Staging bắt đầu bằng sk_test_',
    );
    check(
      'AHAMOVE_STAGING_SERVICE_ID',
      env.AHAMOVE_STAGING_SERVICE_ID.length <= 80 && STAGING_SERVICE_REGEX.test(env.AHAMOVE_STAGING_SERVICE_ID),
      'cần mã dịch vụ hợp lệ, ví dụ SGN-BIKE',
    );
    for (const key of [
      'AHAMOVE_STAGING_ACCOUNT_MOBILE',
      'AHAMOVE_STAGING_PICKUP_MOBILE',
      'AHAMOVE_STAGING_DROPOFF_MOBILE',
    ] as const) {
      check(key, STAGING_MOBILE_REGEX.test(env[key] ?? ''), 'cần số điện thoại Staging dạng 0 hoặc 84');
    }
    for (const key of ['AHAMOVE_STAGING_PICKUP_ADDRESS', 'AHAMOVE_STAGING_DROPOFF_ADDRESS'] as const) {
      const address = env[key];
      check(key, !!address && address.length <= 500, 'cần địa chỉ thử nghiệm tối đa 500 ký tự');
    }
    check(
      'AHAMOVE_STAGING_WEBHOOK_TOKEN',
      /^[!-~]{32,256}$/.test(env.AHAMOVE_STAGING_WEBHOOK_TOKEN ?? ''),
      'cần mã bí mật riêng từ 32 đến 256 ký tự ASCII hiển thị',
    );
  });

export type EnvConfig = z.infer<typeof envSchema>;

const logger = new Logger('EnvValidation');

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Cấu hình môi trường không hợp lệ:\n${issues}`);
  }

  const env = parsed.data;
  if (env.NODE_ENV === 'development') {
    const reasons = weakJwtSecretReasons(env.JWT_ACCESS_SECRET);
    if (reasons.length) {
      logger.warn(
        `JWT_ACCESS_SECRET ${reasons.join(', ')} — chỉ chấp nhận khi phát triển, NODE_ENV=production sẽ từ chối khởi động.`,
      );
    }
  }
  if (env.NODE_ENV === 'production' && env.PAYMENT_MOCK_ENABLED) {
    logger.warn('PAYMENT_MOCK_ENABLED=true ở production: cổng thanh toán mô phỏng đang được bật.');
  }
  return env;
}
