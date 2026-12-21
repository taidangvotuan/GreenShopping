import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { parseAhamoveWebhookEvent } from '../../src/modules/shipment-carbon/shipments/ahamove-webhook-event';
import { AhamoveWebhookController } from '../../src/modules/shipment-carbon/shipments/ahamove-webhook.controller';
import type { ShipmentsService } from '../../src/modules/shipment-carbon/shipments/shipments.service';

const orderId = '26ABCDEF';
const trackingNumber = 'GS-test-order-1';
const validToken = 'local-webhook-token-for-unit-testing';
const destination = { tracking_number: trackingNumber };

describe('Ahamove Staging v3 callbacks', () => {
  it('binds the unmodified partner reference on early callbacks', () => {
    expect(
      parseAhamoveWebhookEvent({
        _id: orderId,
        status: 'ACCEPTED',
        accept_time: 1_775_000_005,
        path: [{}, destination],
        api_key: 'not-persisted',
      }),
    ).toEqual({
      orderId,
      callbackId: orderId,
      trackingNumber,
      status: 'READY',
      occurredAt: new Date(1_775_000_005_000),
    });
  });

  it('separates pickup, approach, and successful drop-off', () => {
    const body = {
      _id: orderId,
      status: 'IN PROCESS',
      pickup_time: 1_775_000_006,
    };
    expect(parseAhamoveWebhookEvent(body)).toMatchObject({
      status: 'IN_TRANSIT',
      occurredAt: new Date(1_775_000_006_000),
    });
    const approach = parseAhamoveWebhookEvent({
      ...body,
      sub_status: 'COMPLETING',
    });
    expect(approach?.status).toBe('OUT_FOR_DELIVERY');
    expect(approach?.occurredAt).toBeUndefined();

    expect(
      parseAhamoveWebhookEvent({
        ...body,
        _id: `${orderId}-1`,
        path: [
          {},
          {
            ...destination,
            status: 'COMPLETED',
            complete_time: 1_775_000_007.125,
          },
        ],
      }),
    ).toEqual({
      orderId,
      callbackId: `${orderId}-1`,
      trackingNumber,
      status: 'DELIVERED',
      occurredAt: new Date(1_775_000_007_125),
    });
  });

  it('marks a cancellation as before pickup only when nothing was picked up', () => {
    const body = { _id: orderId, status: 'CANCELLED', cancel_time: 1_775_000_009 };
    expect(parseAhamoveWebhookEvent(body)).toEqual({
      orderId,
      callbackId: orderId,
      status: 'DELIVERY_FAILED',
      occurredAt: new Date(1_775_000_009_000),
      cancelledBeforePickup: true,
    });
    expect(
      parseAhamoveWebhookEvent({ ...body, pickup_time: 1_775_000_006 }),
    ).not.toHaveProperty('cancelledBeforePickup');
  });

  it('does not interpret order completion as drop-off success', () => {
    const body = { _id: orderId, status: 'COMPLETED' };
    expect(parseAhamoveWebhookEvent(body)).toBeUndefined();
    expect(
      parseAhamoveWebhookEvent({
        ...body,
        path: [
          {},
          { ...destination, status: 'FAILED', fail_time: 1_775_000_007 },
        ],
      }),
    ).toMatchObject({
      status: 'DELIVERY_FAILED',
      occurredAt: new Date(1_775_000_007_000),
    });
    expect(
      parseAhamoveWebhookEvent({
        ...body,
        _id: `${orderId}-2`,
        path: [{}, destination, { status: 'COMPLETED' }],
      }),
    ).toBeUndefined();
  });

  it('requires a configured staging token before validating or applying an event', async () => {
    const applyAhamoveStatus = jest.fn();
    const shipments = { applyAhamoveStatus } as unknown as ShipmentsService;
    const values: Record<string, unknown> = {
      AHAMOVE_STAGING_ENABLED: false,
      AHAMOVE_STAGING_WEBHOOK_TOKEN: validToken,
    };
    const config = {
      get: (key: string) => values[key],
    } as unknown as ConfigService;
    const controller = new AhamoveWebhookController(config, shipments);

    await expect(controller.receive(validToken, null)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    values.AHAMOVE_STAGING_ENABLED = true;
    await expect(controller.receive('wrong', null)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(controller.receive(validToken, null)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(applyAhamoveStatus).not.toHaveBeenCalled();

    await expect(
      controller.receive(validToken, { _id: orderId, status: 'ASSIGNING' }),
    ).resolves.toEqual({ received: true });
    expect(applyAhamoveStatus).toHaveBeenCalledWith(
      expect.objectContaining({ orderId, status: 'READY' }),
    );
  });
});
