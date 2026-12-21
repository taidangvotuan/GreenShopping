import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  parseAhamoveWebhookEvent,
  type AhamoveWebhookEvent,
} from '../ahamove-webhook-event';

const STAGING_ORIGIN = 'https://partner-apistg.ahamove.com';
const STAGING_TRACKING_ORIGIN = 'https://expressstg.ahamove.com';
const REQUEST_TIMEOUT_MS = 8_000;
const trackingReference = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const providerOrderId = z.string().regex(/^[A-Za-z0-9]{1,64}$/);
const tokenResponse = z.object({
  token: z.string().regex(/^[A-Za-z0-9._~-]{1,8192}$/),
});
const path = z.array(z.object({ tracking_number: z.string().nullish() }));
const createResponse = z.object({
  order_id: providerOrderId,
  shared_link: z.string().nullish(),
  order: z.object({ path: path.optional() }).optional(),
});
const lookupResponse = z.array(
  z.looseObject({
    _id: providerOrderId,
    path: z.array(z.looseObject({ tracking_number: z.string().nullish() })),
    shared_link: z.string().nullish(),
  }),
);

export interface AhamoveStagingOrder {
  orderId: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  event?: AhamoveWebhookEvent;
}

type CreateOutcome = 'NOT_CREATED' | 'UNKNOWN';

export class AhamoveStagingError extends Error {
  constructor(
    readonly outcome: CreateOutcome,
    message: string,
  ) {
    super(message);
    this.name = 'AhamoveStagingError';
  }
}

function normalizeMobile(mobile: string) {
  return mobile.startsWith('0')
    ? `84${mobile.slice(1)}`
    : mobile.replace(/^\+/, '');
}

function stagingTrackingUrl(value?: string | null) {
  if (!value || value.length > 500) return null;
  try {
    const url = new URL(value);
    const isStagingLink =
      url.origin === STAGING_TRACKING_ORIGIN &&
      !url.username &&
      !url.password &&
      /^\/s\/[A-Za-z0-9_-]+$/.test(url.pathname) &&
      !url.search &&
      !url.hash;
    return isStagingLink ? url.toString() : null;
  } catch {
    return null;
  }
}

@Injectable()
export class AhamoveStagingAdapter {
  readonly enabled: boolean;
  private token?: string;
  private authentication?: Promise<string>;

  constructor(private readonly config: ConfigService) {
    this.enabled =
      config.get<boolean>('AHAMOVE_STAGING_ENABLED') === true &&
      config.get<string>('NODE_ENV') !== 'production';
  }

  async createOrder({
    partnerOrderId,
  }: {
    partnerOrderId: string;
  }): Promise<AhamoveStagingOrder> {
    this.checkReference(partnerOrderId);
    const response = await this.authorizedRequest('/v3/orders', {
      method: 'POST',
      body: JSON.stringify({
        order_time: 0,
        service_id: this.config.getOrThrow<string>(
          'AHAMOVE_STAGING_SERVICE_ID',
        ),
        requests: [],
        payment_method: 'BALANCE',
        path: [
          {
            address: this.config.getOrThrow<string>(
              'AHAMOVE_STAGING_PICKUP_ADDRESS',
            ),
            name: 'GreenShopping Demo Pickup',
            mobile: normalizeMobile(
              this.config.getOrThrow<string>('AHAMOVE_STAGING_PICKUP_MOBILE'),
            ),
          },
          {
            address: this.config.getOrThrow<string>(
              'AHAMOVE_STAGING_DROPOFF_ADDRESS',
            ),
            name: 'GreenShopping Demo Drop-off',
            mobile: normalizeMobile(
              this.config.getOrThrow<string>('AHAMOVE_STAGING_DROPOFF_MOBILE'),
            ),
            tracking_number: partnerOrderId,
            cod: 0,
          },
        ],
      }),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      // These provider responses explicitly reject the create request. After an ambiguous failure,
      // a second POST can create a duplicate when duplicate tracking numbers are allowed upstream.
      if ([400, 401, 404, 406].includes(response.status)) {
        throw new AhamoveStagingError(
          'NOT_CREATED',
          'Ahamove Staging từ chối tạo vận đơn.',
        );
      }
      throw new AhamoveStagingError(
        'UNKNOWN',
        'Chưa xác định được kết quả tạo vận đơn Ahamove.',
      );
    }
    const parsed = createResponse.safeParse(await this.readJson(response));
    if (!parsed.success) {
      throw new AhamoveStagingError(
        'UNKNOWN',
        'Ahamove chưa trả về mã vận đơn hợp lệ.',
      );
    }
    const returnedReference = parsed.data.order?.path?.[1]?.tracking_number;
    if (returnedReference && returnedReference !== partnerOrderId) {
      throw new AhamoveStagingError(
        'UNKNOWN',
        'Mã đối chiếu vận đơn Ahamove không khớp.',
      );
    }
    return {
      orderId: parsed.data.order_id,
      trackingNumber: partnerOrderId,
      trackingUrl: stagingTrackingUrl(parsed.data.shared_link),
    };
  }

  async findOrderByTrackingNumber(
    partnerOrderId: string,
  ): Promise<AhamoveStagingOrder | null> {
    this.checkReference(partnerOrderId);
    let response = await this.authorizedRequest(
      `/v3/orders/tracks/${encodeURIComponent(partnerOrderId)}`,
      { method: 'GET' },
    );
    if (response.status === 404) {
      // The reference documents both a path parameter and a query parameter for this GET.
      await response.body?.cancel().catch(() => undefined);
      const query = new URLSearchParams({ tracking_number: partnerOrderId });
      response = await this.authorizedRequest(`/v3/orders/tracks?${query}`, {
        method: 'GET',
      });
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 404) return null;
      throw new AhamoveStagingError(
        'UNKNOWN',
        'Không thể tra vận đơn trên Ahamove Staging.',
      );
    }
    const parsed = lookupResponse.safeParse(await this.readJson(response));
    if (!parsed.success) {
      throw new AhamoveStagingError(
        'UNKNOWN',
        'Ahamove trả dữ liệu tra cứu không hợp lệ.',
      );
    }
    if (parsed.data.length === 0) return null;
    const matching = parsed.data.filter(
      (order) => order.path[1]?.tracking_number === partnerOrderId,
    );
    if (matching.length !== 1) {
      throw new AhamoveStagingError(
        'UNKNOWN',
        'Không xác định được vận đơn Ahamove duy nhất.',
      );
    }
    const [order] = matching;
    let event: AhamoveWebhookEvent | undefined;
    try {
      event = parseAhamoveWebhookEvent(order);
    } catch (error) {
      // Missing or malformed status does not invalidate the independently verified order ID.
      if (!(error instanceof BadRequestException)) throw error;
    }
    return {
      orderId: order._id,
      trackingNumber: partnerOrderId,
      trackingUrl: stagingTrackingUrl(order.shared_link),
      ...(event ? { event } : {}),
    };
  }

  /**
   * Trạng thái hiện tại theo mã vận đơn Ahamove. Dùng API chi tiết vì /v3/orders/tracks chỉ tìm trong
   * 7 ngày gần nhất và không trả mốc thời gian giao, hủy.
   */
  async getOrderEvent(
    orderId: string,
  ): Promise<AhamoveWebhookEvent | undefined> {
    if (!this.enabled || !providerOrderId.safeParse(orderId).success) {
      throw new AhamoveStagingError(
        'UNKNOWN',
        'Không thể tra mã vận đơn Ahamove này.',
      );
    }
    const response = await this.authorizedRequest(`/v3/orders/${orderId}`, {
      method: 'GET',
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new AhamoveStagingError(
        'UNKNOWN',
        'Không thể tra vận đơn trên Ahamove Staging.',
      );
    }
    const order = await this.readJson(response);
    if (!z.looseObject({ _id: z.literal(orderId) }).safeParse(order).success) {
      throw new AhamoveStagingError(
        'UNKNOWN',
        'Ahamove trả dữ liệu tra cứu không hợp lệ.',
      );
    }
    try {
      return parseAhamoveWebhookEvent(order);
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      throw new AhamoveStagingError(
        'UNKNOWN',
        'Ahamove trả dữ liệu tra cứu không hợp lệ.',
      );
    }
  }

  private checkReference(partnerOrderId: string) {
    if (!this.enabled) {
      throw new AhamoveStagingError(
        'NOT_CREATED',
        'Ahamove Staging chưa được bật.',
      );
    }
    if (!trackingReference.safeParse(partnerOrderId).success) {
      throw new AhamoveStagingError(
        'NOT_CREATED',
        'Mã đối chiếu vận đơn không hợp lệ.',
      );
    }
  }

  private async authorizedRequest(pathname: string, options: RequestInit) {
    const send = (token: string) =>
      this.send(pathname, {
        ...options,
        headers: { Authorization: `Bearer ${token}` },
      });
    const token = await this.accessToken();
    const response = await send(token);
    if (response.status !== 401) return response;

    // Ahamove invalidates an older access token when issuing a new one. Share a refresh in flight.
    await response.body?.cancel().catch(() => undefined);
    if (this.token === token) this.token = undefined;
    return send(await this.accessToken());
  }

  private async accessToken() {
    if (this.token) return this.token;
    this.authentication ??= this.authenticate().finally(() => {
      this.authentication = undefined;
    });
    return this.authentication;
  }

  private async authenticate() {
    const response = await this.send(
      '/v3/accounts/token',
      {
        method: 'POST',
        body: JSON.stringify({
          mobile: normalizeMobile(
            this.config.getOrThrow<string>('AHAMOVE_STAGING_ACCOUNT_MOBILE'),
          ),
          api_key: this.config.getOrThrow<string>('AHAMOVE_STAGING_API_KEY'),
        }),
      },
      'NOT_CREATED',
    );
    if (!response.ok) await response.body?.cancel().catch(() => undefined);
    const result = tokenResponse.safeParse(
      response.ok ? await this.readJson(response) : undefined,
    );
    if (!result.success) {
      throw new AhamoveStagingError(
        'NOT_CREATED',
        'Không thể xác thực tài khoản Ahamove Staging.',
      );
    }
    this.token = result.data.token;
    return this.token;
  }

  private async send(
    pathname: string,
    options: RequestInit,
    outcome: CreateOutcome = 'UNKNOWN',
  ) {
    try {
      return await fetch(`${STAGING_ORIGIN}${pathname}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...options.headers,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        redirect: 'error',
      });
    } catch {
      // Neither provider error bodies nor exceptions include safe-to-return account information.
      throw new AhamoveStagingError(
        outcome,
        'Không kết nối được Ahamove Staging.',
      );
    }
  }

  private async readJson(response: Response): Promise<unknown> {
    try {
      return await response.json();
    } catch {
      return undefined;
    }
  }
}
