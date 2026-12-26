import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { MailService } from '../src/modules/mail/mail.service';

/** Thay hàm gửi email bằng hộp thư trong bộ nhớ: trả về hàm đọc mã mới nhất đã gửi tới một địa chỉ. */
export function captureCodes(app: INestApplication<App>): (email: string) => string {
  const inbox = new Map<string, string>();
  jest.spyOn(app.get(MailService), 'send').mockImplementation((message) => {
    inbox.set(message.to, /\b\d{6}\b/.exec(message.text)![0]);
    return Promise.resolve();
  });
  return (email) => inbox.get(email.toLowerCase())!;
}

/** Đăng ký đủ 2 bước (202 → nhập mã); trả về response của bước xác thực (201 = đã tạo tài khoản). */
export async function registerVerified(
  app: INestApplication<App>,
  codeOf: (email: string) => string,
  body: { email: string } & Record<string, unknown>,
) {
  const started = await request(app.getHttpServer()).post('/api/auth/register').send(body).expect(202);
  return request(app.getHttpServer())
    .post('/api/auth/register/verify')
    .send({ registrationId: started.body.data.registrationId, code: codeOf(body.email) });
}
