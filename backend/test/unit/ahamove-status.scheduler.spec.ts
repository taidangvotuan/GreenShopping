import type { AhamoveWebhookEvent } from '../../src/modules/shipment-carbon/shipments/ahamove-webhook-event';
import {
  AHAMOVE_SYNC_BATCH,
  AhamoveStatusScheduler,
} from '../../src/modules/shipment-carbon/shipments/ahamove-status.scheduler';
import {
  AhamoveStagingError,
  type AhamoveStagingAdapter,
} from '../../src/modules/shipment-carbon/shipments/providers/ahamove-staging.adapter';
import type { ShipmentsService } from '../../src/modules/shipment-carbon/shipments/shipments.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

interface Row {
  id: string;
  subOrderId: string;
  trackingCode: string | null;
}

const row = (n: number, trackingCode: string | null = `AHA${n}`): Row => ({
  id: `shipment-${n}`,
  subOrderId: `sub-order-${n}`,
  trackingCode,
});
const eventOf = (orderId: string): AhamoveWebhookEvent => ({ orderId, callbackId: orderId, status: 'IN_TRANSIT' });

function setup(rows: Row[], enabled = true) {
  const findMany = jest.fn((_args: { where: Record<string, unknown> }) => Promise.resolve(rows));
  const adapter = {
    enabled,
    getOrderEvent: jest.fn<ReturnType<AhamoveStagingAdapter['getOrderEvent']>, [string]>((orderId) => Promise.resolve(eventOf(orderId))),
    findOrderByTrackingNumber: jest.fn<ReturnType<AhamoveStagingAdapter['findOrderByTrackingNumber']>, [string]>(),
  };
  const applyAhamoveStatus = jest.fn<Promise<void>, [AhamoveWebhookEvent]>().mockResolvedValue(undefined);
  const scheduler = new AhamoveStatusScheduler(
    { shipment: { findMany }, orderStatusEvent: { count: jest.fn().mockResolvedValue(0) } } as unknown as PrismaService,
    adapter as unknown as AhamoveStagingAdapter,
    { applyAhamoveStatus } as unknown as ShipmentsService,
  );
  return { scheduler, findMany, adapter, applyAhamoveStatus };
}

describe('AhamoveStatusScheduler — tự lấy trạng thái, không cần webhook', () => {
  it('không truy vấn gì khi Ahamove Staging đang tắt', async () => {
    const { scheduler, findMany } = setup([row(1)], false);
    await expect(scheduler.sync()).resolves.toEqual({ checked: 0, failed: 0 });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('chỉ hỏi vận đơn Ahamove chưa giao xong và áp dụng trạng thái nhận được', async () => {
    const { scheduler, findMany, adapter, applyAhamoveStatus } = setup([row(1)]);
    await expect(scheduler.sync()).resolves.toEqual({ checked: 1, failed: 0 });
    expect(findMany.mock.calls[0][0].where).toEqual({
      provider: 'AHAMOVE_STAGING',
      dispatchStatus: { in: ['CREATED', 'UNKNOWN'] },
      subOrder: { status: { in: ['READY', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'] } },
    });
    expect(adapter.findOrderByTrackingNumber).not.toHaveBeenCalled();
    expect(applyAhamoveStatus).toHaveBeenCalledWith(eventOf('AHA1'));
  });

  it('chưa có mã vận đơn thì tra theo mã đối chiếu, chưa thấy thì bỏ qua', async () => {
    const { scheduler, adapter, applyAhamoveStatus } = setup([row(1, null), row(2, null)]);
    adapter.findOrderByTrackingNumber.mockResolvedValueOnce(null).mockResolvedValueOnce({
      orderId: 'AHA2', trackingNumber: 'sub-order-2', trackingUrl: null, event: eventOf('AHA2'),
    });
    await expect(scheduler.sync()).resolves.toEqual({ checked: 2, failed: 0 });
    expect(adapter.getOrderEvent).not.toHaveBeenCalled();
    expect(applyAhamoveStatus.mock.calls).toEqual([[eventOf('AHA2')]]);
  });

  it('một vận đơn lỗi không chặn các vận đơn còn lại', async () => {
    const { scheduler, adapter, applyAhamoveStatus } = setup([row(1), row(2)]);
    adapter.getOrderEvent.mockRejectedValueOnce(new AhamoveStagingError('UNKNOWN', 'Hết thời gian chờ'));
    await expect(scheduler.sync()).resolves.toEqual({ checked: 2, failed: 1 });
    expect(applyAhamoveStatus.mock.calls).toEqual([[eventOf('AHA2')]]);
  });

  it('không đăng nhập được Ahamove thì dừng lượt này, không gọi dồn', async () => {
    const { scheduler, adapter } = setup([row(1), row(2)]);
    adapter.getOrderEvent.mockRejectedValue(new AhamoveStagingError('NOT_CREATED', 'Không thể xác thực'));
    await expect(scheduler.sync()).resolves.toEqual({ checked: 1, failed: 1 });
    expect(adapter.getOrderEvent).toHaveBeenCalledTimes(1);
  });

  it('lô đầy thì lượt sau đi tiếp, hết danh sách thì quay lại từ đầu', async () => {
    const full = Array.from({ length: AHAMOVE_SYNC_BATCH }, (_, n) => row(n));
    const { scheduler, findMany } = setup(full);
    findMany.mockResolvedValueOnce(full).mockResolvedValue([row(99)]);
    await scheduler.sync();
    await scheduler.sync();
    await scheduler.sync();
    expect(findMany.mock.calls.map(([{ where }]) => where.id)).toEqual([
      undefined,
      { gt: full.at(-1)?.id },
      undefined,
    ]);
  });
});
