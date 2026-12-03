import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import {
  computeGreenScore,
  type ComputeOptions,
  type CriterionInput,
  type EvidenceInput,
  type GreenScoreResult,
} from './green-score';

type Db = Prisma.TransactionClient | PrismaService;

export interface EvaluationSummary {
  id: string;
  version: number;
  score: number | null;
  status: 'PUBLISHED' | 'INCOMPLETE';
  explanation: string;
  evaluatedAt: Date;
}

export interface GreenScorePreview {
  ruleVersion: number | null;
  /** Chỉ tính minh chứng đã APPROVED còn hiệu lực — điểm sẽ công bố nếu hoàn tất duyệt ngay lúc này */
  current: GreenScoreResult;
  /** Coi minh chứng đang chờ duyệt (còn hạn) như sẽ được duyệt — "Green Score dự kiến" của UC-11 */
  projected: GreenScoreResult;
}

/**
 * Khóa dòng product (SELECT ... FOR UPDATE) → mọi thao tác ghi hồ sơ xanh / tính điểm / đổi trạng thái của cùng
 * sản phẩm chạy tuần tự: version GreenEvaluation không trùng, kiểm tra "hết hồ sơ chờ duyệt" luôn nhất quán.
 */
export async function lockProduct(db: Prisma.TransactionClient, productId: string): Promise<void> {
  const rows = await db.$queryRaw<{ product_id: string }[]>`
    SELECT product_id FROM product WHERE product_id = ${productId} FOR UPDATE`;
  if (!rows.length) throw new NotFoundException('Không tìm thấy sản phẩm');
}

@Injectable()
export class GreenEvaluationService {
  constructor(private readonly db: PrismaService) {}

  /** Bộ tiêu chí đang áp dụng (is_active = true) dưới dạng đầu vào của hàm tính điểm. */
  async activeCriteria(db: Db = this.db): Promise<CriterionInput[]> {
    const rows = await db.greenCriterion.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
      select: { id: true, code: true, name: true, weight: true, isRequired: true, ruleVersion: true },
    });
    return rows.map((row) => ({ ...row, weight: Number(row.weight) }));
  }

  async score(
    productId: string,
    now = new Date(),
    options: ComputeOptions = {},
    db: Db = this.db,
  ): Promise<GreenScoreResult> {
    const [criteria, evidences] = await Promise.all([
      this.activeCriteria(db),
      db.productGreenEvidence.findMany({
        where: {
          productId,
          verificationStatus: { in: options.includePending ? ['APPROVED', 'PENDING'] : ['APPROVED'] },
        },
        select: {
          id: true,
          verificationStatus: true,
          verifiedScore: true,
          validFrom: true,
          validTo: true,
          submittedAt: true,
          criterion: { select: { code: true } },
        },
      }),
    ]);
    const inputs: EvidenceInput[] = evidences.map((item) => ({
      id: item.id,
      criterionCode: item.criterion.code,
      status: item.verificationStatus,
      verifiedScore: item.verifiedScore,
      validFrom: item.validFrom,
      validTo: item.validTo,
      submittedAt: item.submittedAt,
    }));
    return computeGreenScore(criteria, inputs, now, options);
  }

  /** UC-11: Green Score dự kiến trước khi gửi duyệt (không ghi CSDL, không công bố). */
  async preview(productId: string, now = new Date(), db: Db = this.db): Promise<GreenScorePreview> {
    const [current, projected] = await Promise.all([
      this.score(productId, now, {}, db),
      this.score(productId, now, { includePending: true }, db),
    ]);
    return { ruleVersion: projected.ruleVersion, current, projected };
  }

  /**
   * UC-09 / FR-25: tính và LƯU phiên bản GreenEvaluation mới (version + 1), chuyển các phiên bản trước sang
   * SUPERSEDED, ghi GreenEvaluationDetail cho từng tiêu chí (chụp weight_snapshot), cập nhật
   * Product.green_score / green_evaluation_status và audit log. Phải gọi trong transaction đã lockProduct().
   * actorId = null khi tác vụ định kỳ (hết hạn hồ sơ) thực hiện.
   */
  async evaluate(
    tx: Prisma.TransactionClient,
    productId: string,
    actorId: string | null,
    now = new Date(),
    reason?: string,
  ): Promise<EvaluationSummary> {
    const result = await this.score(productId, now, {}, tx);
    const last = await tx.greenEvaluation.findFirst({
      where: { productId },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const version = (last?.version ?? 0) + 1;
    const explanation = reason ? `${reason} ${result.explanation}` : result.explanation;

    await tx.greenEvaluation.updateMany({
      where: { productId, status: { not: 'SUPERSEDED' } },
      data: { status: 'SUPERSEDED' },
    });
    const evaluation = await tx.greenEvaluation.create({
      data: {
        productId,
        evaluatedById: actorId,
        version,
        score: result.score,
        status: result.status,
        explanation,
        evaluatedAt: now,
        details: {
          create: result.details.map((detail) => ({
            criterionId: detail.criterionId,
            score: detail.score,
            weightSnapshot: detail.weight,
            result: detail.result,
            explanation: detail.explanation,
            evidenceId: detail.evidenceId,
          })),
        },
      },
      select: { id: true },
    });
    await tx.product.update({
      where: { id: productId },
      data: { greenScore: result.score, greenEvaluationStatus: result.status },
    });
    await writeAudit(tx, {
      actorUserId: actorId,
      action: SHOP_PRODUCT_AUDIT.GREEN_EVALUATION_CREATE,
      entityType: 'Product',
      entityId: productId,
      newValue: {
        evaluationId: evaluation.id,
        version,
        score: result.score,
        status: result.status,
        ruleVersion: result.ruleVersion,
      },
    });
    return {
      id: evaluation.id,
      version,
      score: result.score,
      status: result.status,
      explanation,
      evaluatedAt: now,
    };
  }
}
