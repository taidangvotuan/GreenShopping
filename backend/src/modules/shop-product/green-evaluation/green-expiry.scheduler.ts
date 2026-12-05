import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../../prisma/prisma.service';
import { SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import { GreenEvaluationService, lockProduct } from './green-evaluation.service';

export interface ExpirySweepResult {
  checkedAt: string;
  expiredCertifications: number;
  expiredEvidences: number;
  reevaluatedProducts: number;
}

/** Số sản phẩm tối đa mỗi lượt quét; phần còn lại xử lý ở lượt sau. */
const BATCH = 500;

/**
 * FR-25 / UC-09 (System - Scheduler): định kỳ chuyển chứng nhận / minh chứng APPROVED đã quá hạn sang EXPIRED
 * (ẩn nhãn xanh tương ứng), rồi tính lại Green Score và tạo GreenEvaluation version mới (evaluated_by = NULL).
 * Mỗi sản phẩm xử lý trong transaction riêng có khóa dòng product → không chen với lượt duyệt của Staff.
 */
@Injectable()
export class GreenExpiryScheduler {
  private readonly logger = new Logger(GreenExpiryScheduler.name);
  private running = false;

  constructor(
    private readonly db: PrismaService,
    private readonly evaluations: GreenEvaluationService,
  ) {}

  @Cron(CronExpression.EVERY_30_MINUTES, { name: 'green-record-expiry' })
  async handleCron(): Promise<void> {
    // E2E kích hoạt quét qua POST /green-moderation/expiry-sweep → không để cron chạy chen giữa các bước kiểm thử
    if (process.env.NODE_ENV === 'test' || this.running) return;
    this.running = true;
    try {
      const result = await this.sweep();
      if (result.reevaluatedProducts) {
        this.logger.log(JSON.stringify({ event: 'green.expiry_sweep', ...result }));
      }
    } catch (error) {
      this.logger.error('Không quét được hồ sơ xanh hết hạn', error instanceof Error ? error.stack : error);
    } finally {
      this.running = false;
    }
  }

  async sweep(now = new Date()): Promise<ExpirySweepResult> {
    const [certifications, evidences] = await Promise.all([
      this.db.productCertification.findMany({
        where: { currentVersion: true, verificationStatus: 'APPROVED', expiresAt: { lte: now } },
        select: { productId: true },
        distinct: ['productId'],
        take: BATCH,
      }),
      this.db.productGreenEvidence.findMany({
        where: { verificationStatus: 'APPROVED', validTo: { lte: now } },
        select: { productId: true },
        distinct: ['productId'],
        take: BATCH,
      }),
    ]);
    const productIds = [...new Set([...certifications, ...evidences].map((row) => row.productId))].sort();

    const result: ExpirySweepResult = {
      checkedAt: now.toISOString(),
      expiredCertifications: 0,
      expiredEvidences: 0,
      reevaluatedProducts: 0,
    };
    for (const productId of productIds) {
      const changed = await this.db.$transaction(async (tx) => {
        await lockProduct(tx, productId);
        const certs = await tx.productCertification.updateMany({
          where: { productId, currentVersion: true, verificationStatus: 'APPROVED', expiresAt: { lte: now } },
          data: { verificationStatus: 'EXPIRED' },
        });
        const evs = await tx.productGreenEvidence.updateMany({
          where: { productId, verificationStatus: 'APPROVED', validTo: { lte: now } },
          data: { verificationStatus: 'EXPIRED' },
        });
        if (certs.count + evs.count === 0) return null;
        await writeAudit(tx, {
          actorUserId: null,
          action: SHOP_PRODUCT_AUDIT.GREEN_RECORD_EXPIRE,
          entityType: 'Product',
          entityId: productId,
          newValue: { expiredCertifications: certs.count, expiredEvidences: evs.count, at: now.toISOString() },
          note: 'Tác vụ định kỳ',
        });
        await this.evaluations.evaluate(
          tx,
          productId,
          null,
          now,
          'Hệ thống: hồ sơ xanh hết hạn đã chuyển EXPIRED và được ẩn khỏi nhãn xanh.',
        );
        return { certs: certs.count, evs: evs.count };
      });
      if (!changed) continue;
      result.expiredCertifications += changed.certs;
      result.expiredEvidences += changed.evs;
      result.reevaluatedProducts += 1;
    }
    return result;
  }
}
