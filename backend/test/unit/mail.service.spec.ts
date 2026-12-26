import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { verificationEmail } from '../../src/modules/auth-user/auth/registration-code';
import { MailService } from '../../src/modules/mail/mail.service';

const sendMail = jest.fn();
jest.mock('nodemailer', () => ({ createTransport: jest.fn(() => ({ sendMail })) }));

const smtp = { SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: 587, SMTP_USER: 'shop@example.com', SMTP_PASS: 'app-password' };
const create = (env: Record<string, unknown>) =>
  new MailService({ get: (key: string) => env[key] } as unknown as ConfigService);
const message = verificationEmail('khach@example.com', '<b>An</b> & "Bình"', '042917');

describe('MailService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('có SMTP → gửi qua SMTP, cổng 587 bắt buộc STARTTLS, không in mã ra log', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await create({ NODE_ENV: 'development', ...smtp }).send(message);
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'smtp.gmail.com', port: 587, secure: false, requireTLS: true }),
    );
    expect(sendMail).toHaveBeenCalledWith({ from: '"Green Shopping" <shop@example.com>', ...message });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('cổng 465 → TLS ngay từ đầu', () => {
    create({ NODE_ENV: 'production', ...smtp, SMTP_PORT: 465 });
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ secure: true }));
  });

  it('NODE_ENV=test không bao giờ gửi email thật dù có SMTP', async () => {
    await create({ NODE_ENV: 'test', ...smtp }).send(message);
    expect(createTransport).not.toHaveBeenCalled();
  });

  it('development chưa có SMTP → cảnh báo kèm mã trong log backend', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await create({ NODE_ENV: 'development' }).send(message);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('042917'));
    warn.mockRestore();
  });

  it('họ tên người dùng nhập được escape trong nội dung HTML', () => {
    expect(message.html).not.toContain('<b>An</b>');
    expect(message.html).toContain('&#60;b&#62;An');
  });
});
