import { ConfigService } from '@nestjs/config';
import { validateEnv } from '../../src/common/config/env.validation';
import { AhamoveStagingAdapter } from '../../src/modules/shipment-carbon/shipments/providers/ahamove-staging.adapter';

const ORIGIN = 'https://partner-apistg.ahamove.com';
const REFERENCE = 'GS-7b94c6207f5542f7a54de663e6609991';
const stageEnv = {
  AHAMOVE_STAGING_ENABLED: 'true',
  AHAMOVE_STAGING_API_KEY: 'sk_test_example_for_unit_test',
  AHAMOVE_STAGING_ACCOUNT_MOBILE: '+84900000003',
  AHAMOVE_STAGING_PICKUP_ADDRESS:
    'Điểm lấy giả lập, Thành phố Hồ Chí Minh, Việt Nam',
  AHAMOVE_STAGING_PICKUP_MOBILE: '0900000004',
  AHAMOVE_STAGING_DROPOFF_ADDRESS:
    'Điểm giao giả lập, Thành phố Hồ Chí Minh, Việt Nam',
  AHAMOVE_STAGING_DROPOFF_MOBILE: '84900000005',
  AHAMOVE_STAGING_WEBHOOK_TOKEN: 'unit_test_webhook_token_only_0001',
};

function baseEnv(overrides: Record<string, unknown> = {}) {
  return {
    NODE_ENV: 'test',
    DATABASE_URL: 'mysql://green_app:pw@db.internal:3306/green_shopping_test',
    JWT_ACCESS_SECRET: 'unit_test_jwt_secret_only_0001',
    PASSWORD_SALT: 'unit_test_password_salt_only_0001',
    ...overrides,
  };
}

function adapter(overrides: Record<string, unknown> = stageEnv) {
  return new AhamoveStagingAdapter(
    new ConfigService(validateEnv(baseEnv(overrides))),
  );
}

describe('Ahamove Staging transport', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Unexpected fetch'));
  });

  afterEach(() => fetchMock.mockRestore());

  it('keeps the provider disabled by default without calling the network', async () => {
    const client = adapter({});
    expect(client.enabled).toBe(false);
    await expect(
      client.createOrder({ partnerOrderId: REFERENCE }),
    ).rejects.toMatchObject({
      outcome: 'NOT_CREATED',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires a staging key and a separate webhook secret, and fails fast in production', () => {
    expect(() =>
      validateEnv(
        baseEnv({ ...stageEnv, AHAMOVE_STAGING_API_KEY: 'sk_live_example' }),
      ),
    ).toThrow(/AHAMOVE_STAGING_API_KEY/);
    expect(() =>
      validateEnv(baseEnv({ ...stageEnv, AHAMOVE_STAGING_WEBHOOK_TOKEN: '' })),
    ).toThrow(/AHAMOVE_STAGING_WEBHOOK_TOKEN/);
    expect(() =>
      validateEnv(baseEnv({ ...stageEnv, NODE_ENV: 'production' })),
    ).toThrow(/AHAMOVE_STAGING_ENABLED/);
  });

  it('exchanges the key for a bearer token and sends a single demo delivery with zero COD', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ token: 'unit.test.token' }),
    );
    fetchMock.mockResolvedValueOnce(
      Response.json({
        order_id: '26ABCDEF',
        shared_link: 'https://expressstg.ahamove.com/s/26TRACK',
        order: { path: [{}, { tracking_number: REFERENCE }] },
      }),
    );

    await expect(
      adapter().createOrder({ partnerOrderId: REFERENCE }),
    ).resolves.toEqual({
      orderId: '26ABCDEF',
      trackingNumber: REFERENCE,
      trackingUrl: 'https://expressstg.ahamove.com/s/26TRACK',
    });
    expect(fetchMock.mock.calls[0]).toEqual([
      `${ORIGIN}/v3/accounts/token`,
      expect.objectContaining({ method: 'POST', redirect: 'error' }),
    ]);
    expect(fetchMock.mock.calls[0][1]?.body).toBe(
      JSON.stringify({
        mobile: '84900000003',
        api_key: stageEnv.AHAMOVE_STAGING_API_KEY,
      }),
    );
    const [url, request] = fetchMock.mock.calls[1];
    expect(url).toBe(`${ORIGIN}/v3/orders`);
    expect(request?.headers).toMatchObject({
      Authorization: 'Bearer unit.test.token',
    });
    expect(JSON.parse(String(request?.body))).toEqual({
      order_time: 0,
      service_id: 'SGN-BIKE',
      requests: [],
      payment_method: 'BALANCE',
      path: [
        {
          address: stageEnv.AHAMOVE_STAGING_PICKUP_ADDRESS,
          name: 'GreenShopping Demo Pickup',
          mobile: '84900000004',
        },
        {
          address: stageEnv.AHAMOVE_STAGING_DROPOFF_ADDRESS,
          name: 'GreenShopping Demo Drop-off',
          mobile: '84900000005',
          tracking_number: REFERENCE,
          cod: 0,
        },
      ],
    });
  });

  it.each([409, 503])(
    'does not retry ambiguous create response %s',
    async (status) => {
      fetchMock.mockResolvedValueOnce(
        Response.json({ token: 'unit.test.token' }),
      );
      fetchMock.mockResolvedValueOnce(new Response('', { status }));

      await expect(
        adapter().createOrder({ partnerOrderId: REFERENCE }),
      ).rejects.toMatchObject({
        outcome: 'UNKNOWN',
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it('recovers by exact partner reference and discards a non-staging link', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ token: 'test.expired.token' }),
    );
    fetchMock.mockResolvedValueOnce(new Response('', { status: 401 }));
    fetchMock.mockResolvedValueOnce(Response.json({ token: 'unit.new.token' }));
    fetchMock.mockResolvedValueOnce(
      Response.json([
        {
          _id: '26ABCDEF',
          shared_link: 'https://expressstg.ahamove.com.example.org/s/26TRACK',
          path: [{}, { tracking_number: REFERENCE }],
        },
      ]),
    );

    await expect(
      adapter().findOrderByTrackingNumber(REFERENCE),
    ).resolves.toEqual({
      orderId: '26ABCDEF',
      trackingNumber: REFERENCE,
      trackingUrl: null,
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      `${ORIGIN}/v3/orders/tracks/${REFERENCE}`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer unit.new.token',
        }),
      }),
    );
  });

  it('falls back to query lookup after a 404 and returns only the parsed delivery event', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ token: 'unit.test.token' }),
    );
    fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }));
    fetchMock.mockResolvedValueOnce(
      Response.json([
        {
          _id: '26ABCDEF',
          status: 'COMPLETED',
          path: [
            {},
            {
              tracking_number: REFERENCE,
              status: 'COMPLETED',
              complete_time: 1_800_000_000,
              mobile: '84900000005',
            },
          ],
        },
      ]),
    );

    await expect(
      adapter().findOrderByTrackingNumber(REFERENCE),
    ).resolves.toEqual({
      orderId: '26ABCDEF',
      trackingNumber: REFERENCE,
      trackingUrl: null,
      event: {
        orderId: '26ABCDEF',
        callbackId: '26ABCDEF',
        trackingNumber: REFERENCE,
        status: 'DELIVERED',
        occurredAt: new Date(1_800_000_000_000),
      },
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${ORIGIN}/v3/orders/tracks/${REFERENCE}`,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      `${ORIGIN}/v3/orders/tracks?tracking_number=${REFERENCE}`,
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('returns no order after both lookups return 404', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ token: 'unit.test.token' }),
    );
    fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }));
    fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }));

    await expect(
      adapter().findOrderByTrackingNumber(REFERENCE),
    ).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('recovers the ID without adding an event if status data is malformed', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ token: 'unit.test.token' }),
    );
    fetchMock.mockResolvedValueOnce(
      Response.json([
        {
          _id: '26ABCDEF',
          status: 123,
          path: [{}, { tracking_number: REFERENCE }],
        },
      ]),
    );

    await expect(
      adapter().findOrderByTrackingNumber(REFERENCE),
    ).resolves.toEqual({
      orderId: '26ABCDEF',
      trackingNumber: REFERENCE,
      trackingUrl: null,
    });
  });

  it('does not treat nonmatching provider lookup as permission to create again', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ token: 'unit.test.token' }),
    );
    fetchMock.mockResolvedValueOnce(
      Response.json([
        {
          _id: '26ABCDEF',
          path: [{}, { tracking_number: 'other-order' }],
        },
      ]),
    );

    await expect(
      adapter().findOrderByTrackingNumber(REFERENCE),
    ).rejects.toMatchObject({
      outcome: 'UNKNOWN',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reads a delivered order by carrier ID with the time of the completed drop-off', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ token: 'unit.test.token' }),
    );
    fetchMock.mockResolvedValueOnce(
      Response.json({
        _id: '26ABCDEF',
        status: 'COMPLETED',
        complete_time: 1796542514,
        path: [
          { status: 'PICKED UP' },
          {
            status: 'COMPLETED',
            tracking_number: REFERENCE,
            complete_time: 1796542513,
          },
        ],
      }),
    );

    await expect(adapter().getOrderEvent('26ABCDEF')).resolves.toEqual({
      orderId: '26ABCDEF',
      callbackId: '26ABCDEF',
      trackingNumber: REFERENCE,
      status: 'DELIVERED',
      occurredAt: new Date(1796542513 * 1000),
    });
    expect(fetchMock.mock.calls[1][0]).toBe(`${ORIGIN}/v3/orders/26ABCDEF`);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'GET' });
  });

  it.each([
    ['another order', () => Response.json({ _id: 'OTHER', status: 'COMPLETED' })],
    ['malformed status', () => Response.json({ _id: '26ABCDEF', status: 123 })],
    ['a provider error', () => new Response('', { status: 503 })],
  ])('rejects an order detail response with %s', async (_case, response) => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ token: 'unit.test.token' }),
    );
    fetchMock.mockResolvedValueOnce(response());
    await expect(adapter().getOrderEvent('26ABCDEF')).rejects.toMatchObject({
      outcome: 'UNKNOWN',
    });
  });
});
