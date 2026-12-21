import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';
import { ahamoveReference } from './ahamove-dispatch.service';
import { AhamoveStagingAdapter, AhamoveStagingError } from './providers/ahamove-staging.adapter';
import { ShipmentsService } from './shipments.service';

/** Số vận đơn tối đa mỗi lượt; phần còn lại được hỏi ở lượt sau. */
export const AHAMOVE_SYNC_BATCH = 20;

/**
 * Backend chủ động hỏi Ahamove trạng thái các vận đơn chưa giao xong, nên không cần URL công khai (ngrok)
 * và lấy bù được mốc bị lỡ khi máy tắt. Webhook vẫn dùng song song: cả hai cùng đi qua applyAhamoveStatus,
 * nơi khóa đơn và chỉ cho trạng thái tiến tới, nên tin trùng hoặc đến muộn không ghi lại lịch sử.
 */
@Injectable()
export class AhamoveStatusScheduler {
  private readonly logger = new Logger(AhamoveStatusScheduler.name);
  private running = false;
  private cursor?: string;
  private lastFailed = 0;

  constructor(
    private readonly db: PrismaService,
    private readonly adapter: AhamoveStagingAdapter,
    private readonly shipments: ShipmentsService,
  ) {}

  @Cron(CronExpression.EVERY_30_SECONDS, { name: 'ahamove-status-sync' })
  async handleCron(): Promise<void> {
    // E2E gọi sync() trực tiếp → không để cron chạy chen giữa các bước kiểm thử
    if (process.env.NODE_ENV === 'test' || this.running) return;
    this.running = true;
    try {
      const { failed } = await this.sync();
      // Chỉ ghi khi số lỗi thay đổi, tránh lặp cùng một cảnh báo mỗi 30 giây lúc mất mạng.
      if (failed && failed !== this.lastFailed) {
        this.logger.warn(`Chưa lấy được trạng thái của ${failed} vận đơn Ahamove Staging, sẽ thử lại.`);
      }
      this.lastFailed = failed;
    } catch (error) {
      this.logger.error('Không đồng bộ được vận đơn Ahamove Staging', error instanceof Error ? error.stack : error);
    } finally {
      this.running = false;
    }
  }

  async sync(): Promise<{ checked: number; failed: number }> {
    const result = { checked: 0, failed: 0 };
    if (!this.adapter.enabled) return result;

    const shipments = await this.db.shipment.findMany({
      where: {
        ...(this.cursor && { id: { gt: this.cursor } }),
        provider: 'AHAMOVE_STAGING',
        dispatchStatus: { in: ['CREATED', 'UNKNOWN'] },
        subOrder: { status: { in: ['READY', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'] } },
      },
      select: { id: true, subOrderId: true, trackingCode: true },
      orderBy: { id: 'asc' },
      take: AHAMOVE_SYNC_BATCH,
    });
    // Lô đầy → lượt sau đi tiếp từ đây; lô thiếu → đã hết danh sách, quay lại từ đầu.
    this.cursor = shipments.length === AHAMOVE_SYNC_BATCH ? shipments.at(-1)?.id : undefined;

    for (const { subOrderId, trackingCode } of shipments) {
      result.checked += 1;
      try {
        const event = trackingCode
          ? await this.adapter.getOrderEvent(trackingCode)
          : (await this.adapter.findOrderByTrackingNumber(await ahamoveReference(this.db, subOrderId)))?.event;
        if (event) await this.shipments.applyAhamoveStatus(event);
      } catch (error) {
        result.failed += 1;
        if (!(error instanceof AhamoveStagingError)) {
          this.logger.error(
            `Không cập nhật được đơn con ${subOrderId} từ Ahamove Staging`,
            error instanceof Error ? error.stack : error,
          );
        } else if (error.outcome === 'NOT_CREATED') {
          // Chưa đăng nhập được Ahamove: các vận đơn còn lại cũng sẽ lỗi, không gọi dồn.
          break;
        }
      }
    }
    return result;
  }
}
