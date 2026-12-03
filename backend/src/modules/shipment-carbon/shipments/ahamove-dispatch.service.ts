import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  AhamoveStagingAdapter,
  AhamoveStagingError,
} from './providers/ahamove-staging.adapter';

export const DISPATCH_CONFIRMATION_WAIT_MS = 60_000;

@Injectable()
export class AhamoveDispatchService {
  private readonly logger = new Logger(AhamoveDispatchService.name);

  constructor(
    private readonly db: PrismaService,
    private readonly adapter: AhamoveStagingAdapter,
  ) {}

  get enabled() {
    return this.adapter.enabled;
  }

  async dispatch(subOrderId: string) {
    const where = { subOrderId, provider: 'AHAMOVE_STAGING', trackingCode: null } as const;
    const now = new Date();
    const claimed = await this.db.shipment.updateMany({
      where: { ...where, dispatchStatus: { in: ['PENDING', 'FAILED'] } },
      data: { dispatchStatus: 'CREATING', dispatchStartedAt: now },
    });
    if (!claimed.count) {
      return this.recover(where, now);
    }

    try {
      const order = await this.adapter.createOrder({ partnerOrderId: subOrderId });
      await this.recordOrder(where, order.orderId);
    } catch (error) {
      this.logger.warn(`Không nhận được kết quả tạo vận đơn thử nghiệm cho đơn con ${subOrderId}.`);
      const notCreated = error instanceof AhamoveStagingError && error.outcome === 'NOT_CREATED';
      await this.db.shipment.updateMany({
        where: { ...where, dispatchStatus: { in: ['CREATING', 'UNKNOWN'] } },
        data: { dispatchStatus: notCreated ? 'FAILED' : 'UNKNOWN' },
      });
    }
  }

  private async recover(
    where: { subOrderId: string; provider: 'AHAMOVE_STAGING'; trackingCode: null },
    now: Date,
  ) {
    // Hết thời gian chờ hoặc kết quả không rõ: chỉ tra cứu, gửi lại có thể tạo vận đơn trùng.
    await this.db.shipment.updateMany({
      where: {
        ...where,
        dispatchStatus: 'CREATING',
        dispatchStartedAt: { lte: new Date(now.getTime() - DISPATCH_CONFIRMATION_WAIT_MS) },
      },
      data: { dispatchStatus: 'UNKNOWN' },
    });
    const unresolved = await this.db.shipment.findFirst({
      where: { ...where, dispatchStatus: 'UNKNOWN' },
      select: { id: true },
    });
    if (!unresolved) return;

    try {
      const order = await this.adapter.findOrderByTrackingNumber(where.subOrderId);
      if (!order) return;
      await this.recordOrder(where, order.orderId);
      return order.event;
    } catch {
      this.logger.warn(`Chưa xác minh được vận đơn Ahamove cho đơn con ${where.subOrderId}.`);
    }
  }

  private async recordOrder(where: Prisma.ShipmentWhereInput, orderId: string) {
    await this.db.shipment.updateMany({
      where: { ...where, dispatchStatus: { in: ['CREATING', 'UNKNOWN'] } },
      data: { trackingCode: orderId, dispatchStatus: 'CREATED' },
    });
  }
}
