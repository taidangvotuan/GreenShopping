import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

const timestamp = z.number().nullish();
const callback = z.object({
  _id: z.string().regex(/^[A-Z0-9]{1,64}(?:-[1-9]\d{0,2})?$/i),
  status: z.string().min(1).max(40),
  sub_status: z.string().max(40).nullish(),
  accept_time: timestamp,
  cancel_time: timestamp,
  complete_time: timestamp,
  create_time: timestamp,
  pickup_time: timestamp,
  path: z
    .array(
      z.object({
        status: z.string().max(40).nullish(),
        tracking_number: z.string().max(80).nullish(),
        complete_time: timestamp,
        fail_time: timestamp,
        return_time: timestamp,
      }),
    )
    .optional(),
});

export interface AhamoveWebhookEvent {
  orderId: string;
  callbackId: string;
  trackingNumber?: string;
  status:
    | 'READY'
    | 'IN_TRANSIT'
    | 'OUT_FOR_DELIVERY'
    | 'DELIVERED'
    | 'DELIVERY_FAILED';
  occurredAt?: Date;
  /** Ahamove hủy vận đơn khi tài xế chưa lấy hàng: hàng còn ở shop, không phải một lần giao thất bại. */
  cancelledBeforePickup?: true;
}

function occurredAt(
  ...values: (number | null | undefined)[]
): Date | undefined {
  for (const value of values) {
    if (value == null || value <= 0) continue;
    const date = new Date(value * 1000);
    if (Number.isFinite(date.getTime())) return date;
  }
  return undefined;
}

/** See https://developers.ahamove.com/en/docs/webhook and the v3 order status flow. */
export function parseAhamoveWebhookEvent(
  payload: unknown,
): AhamoveWebhookEvent | undefined {
  const result = callback.safeParse(payload);
  if (!result.success)
    throw new BadRequestException('Dữ liệu webhook Ahamove không hợp lệ.');

  const order = result.data;
  const [orderId, stop] = order._id.split('-');
  if ((stop && stop !== '1') || (order.path?.length ?? 0) > 2) return undefined;

  // Our requests contain one pickup and one drop-off. A stop callback appends "-1".
  const destination = order.path?.[1];
  const trackingNumber = destination?.tracking_number || undefined;
  const event = { orderId, callbackId: order._id, trackingNumber };

  if (order.status === 'CANCELLED') {
    return {
      ...event,
      status: 'DELIVERY_FAILED',
      occurredAt: occurredAt(order.cancel_time),
      ...(!order.pickup_time && { cancelledBeforePickup: true as const }),
    };
  }
  if (
    destination?.status === 'FAILED' ||
    ['IN_RETURN', 'RETURNED'].includes(order.sub_status ?? '')
  ) {
    return {
      ...event,
      status: 'DELIVERY_FAILED',
      occurredAt: occurredAt(
        destination?.fail_time,
        destination?.return_time,
        order.complete_time,
      ),
    };
  }
  // An order-level COMPLETED can include unsuccessful stops. Only a completed drop-off confirms delivery.
  if (destination?.status === 'COMPLETED') {
    return {
      ...event,
      status: 'DELIVERED',
      occurredAt: occurredAt(destination.complete_time, order.complete_time),
    };
  }

  switch (order.status) {
    case 'IDLE':
    case 'ASSIGNING':
      return {
        ...event,
        status: 'READY',
        occurredAt: occurredAt(order.create_time),
      };
    case 'ACCEPTED':
      return {
        ...event,
        status: 'READY',
        occurredAt: occurredAt(order.accept_time),
      };
    case 'IN PROCESS':
      return order.sub_status === 'COMPLETING'
        ? { ...event, status: 'OUT_FOR_DELIVERY' }
        : {
            ...event,
            status: 'IN_TRANSIT',
            occurredAt: occurredAt(order.pickup_time),
          };
    default:
      return undefined;
  }
}
