import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Gửi email qua SMTP (SMTP_* trong backend/.env). Chưa cấu hình SMTP:
 *  - development: in nội dung ra log backend để vẫn thử được luồng (production bắt buộc có SMTP, xem env.validation.ts);
 *  - test: bỏ qua. Bộ kiểm thử không bao giờ gửi email thật, kể cả khi backend/.env có SMTP.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: ReturnType<typeof createTransport> | null = null;
  private readonly from: string;
  private readonly env: string;

  constructor(config: ConfigService) {
    this.env = config.get<string>('NODE_ENV') ?? 'development';
    const host = config.get<string>('SMTP_HOST');
    const user = config.get<string>('SMTP_USER') ?? '';
    this.from = config.get<string>('MAIL_FROM') || `"Green Shopping" <${user}>`;
    if (!host || this.env === 'test') return;

    const port = config.get<number>('SMTP_PORT') ?? 587;
    this.transport = createTransport({
      host,
      port,
      // 465 = TLS ngay từ đầu; cổng khác (587) bắt buộc nâng cấp STARTTLS trước khi gửi mật khẩu
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user, pass: config.get<string>('SMTP_PASS') ?? '' },
      // Ngắn hơn timeout 15 giây của frontend để người dùng nhận được lỗi rõ ràng
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 8_000,
    });
  }

  async send(message: MailMessage): Promise<void> {
    if (this.transport) {
      await this.transport.sendMail({ from: this.from, ...message });
      return;
    }
    if (this.env === 'development') {
      this.logger.warn(`Chưa cấu hình SMTP_*, email KHÔNG được gửi đi. Tới: ${message.to}\n${message.text}`);
    }
  }
}
