import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { setupApp, setupSwagger } from './../src/common/config/app-setup';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    // Giống main.ts: prefix /api, helmet, CORS, ValidationPipe + Swagger (lỗi sinh tài liệu sẽ làm main.ts không khởi động)
    setupApp(app);
    setupSwagger(app);
    await app.init();
  });

  it('GET /api/docs-json — Swagger sinh được tài liệu, có các API Phase 1 (UC-09/10/11/15/20/22)', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    const paths = Object.keys((res.body as { paths: Record<string, unknown> }).paths);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/api/categories',
        '/api/certifications',
        '/api/green-criteria',
        '/api/shops',
        '/api/shop-approvals/{shopId}/approve',
        '/api/seller/shops/{shopId}/products',
        '/api/seller/products/{productId}/submit',
        '/api/seller/products/{productId}/evidences',
        '/api/green-moderation/queue',
        '/api/green-moderation/certifications/{id}',
        '/api/green-moderation/products/{productId}/suspend',
        '/api/green-moderation/products/{productId}/restore',
        '/api/green-moderation/expiry-sweep',
      ]),
    );
  });

  it('GET /api — được ResponseTransformInterceptor bọc thành { success: true, data, ... }', async () => {
    const res = await request(app.getHttpServer()).get('/api').expect(200);

    expect(res.body).toEqual({
      success: true,
      statusCode: 200,
      message: 'Thành công',
      data: 'Hello World!',
      timestamp: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
  });

  it('route không tồn tại — được HttpExceptionFilter bọc thành { success: false, ... }', async () => {
    const res = await request(app.getHttpServer()).get('/api/khong-ton-tai').expect(404);

    expect(res.body).toEqual({
      success: false,
      statusCode: 404,
      message: expect.any(String),
      path: expect.stringContaining('/khong-ton-tai'),
      timestamp: expect.any(String),
    });
  });

  afterAll(async () => {
    await app?.close();
  });
});
