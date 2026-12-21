import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { pageArgs, pageMeta, type Paged } from '../../../common/utils/pagination.util';
import type { Prisma, ProductStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  GreenEvaluationService,
  lockProduct,
  type EvaluationSummary,
} from '../green-evaluation/green-evaluation.service';
import type { ModerationQueueFilterDto } from '../moderation/dto/product-moderation.dto';
import { escapeLike } from '../products/product-search.service';
import { decimalToNumber, SHOP_PRODUCT_AUDIT, writeAudit } from '../shop-product.shared';
import type { ReviewGreenClaimDto, ReviewGreenEvidenceDto, ReviewGreenItemDto } from './dto/review-certification.dto';
import {
  certificationItemSelect,
  claimItemSelect,
  evidenceItemSelect,
  toCertificationItem,
  toEvidenceItem,
  type CertificationItem,
  type ClaimItem,
  type EvidenceItem,
} from './green-dossier.service';

/** Sản phẩm đã được gửi duyệt (hoặc đang bán và bổ sung hồ sơ) mới được kiểm duyệt hồ sơ xanh. */
const REVIEWABLE: ProductStatus[] = ['PENDING_REVIEW', 'ACTIVE', 'HIDDEN'];

export interface ReviewRound {
  /** true khi lượt duyệt vừa hoàn tất (không còn hồ sơ PENDING) và GreenEvaluation mới đã được tạo */
  completed: boolean;
  remaining: number;
  productStatus: ProductStatus;
  evaluation: EvaluationSummary | null;
}

export interface ModerationQueueItem {
  id: string;
  name: string;
  status: ProductStatus;
  imageUrl: string | null;
  greenScore: number | null;
  suspendedReason: string | null;
  createdAt: Date;
  shop: { id: string; name: string };
  pending: { certifications: number; evidences: number; claims: number };
}

const pendingCount = {
  certifications: { where: { currentVersion: true, verificationStatus: 'PENDING' } },
  greenEvidences: { where: { verificationStatus: 'PENDING' } },
  greenClaims: { where: { status: 'PENDING' } },
} as const satisfies Prisma.ProductCountOutputTypeSelect;

/**
 * UC-09 / FR-16: Staff duyệt RIÊNG từng ProductCertification, ProductGreenEvidence, GreenClaim.
 *  - Chỉ xử lý hồ sơ PENDING (đã xử lý → 409), từ chối bắt buộc review_note (DTO + CHECK của CSDL).
 *  - Không duyệt chứng nhận/minh chứng đã quá hạn.
 *  - Khi không còn hồ sơ PENDING của sản phẩm → hoàn tất lượt duyệt TỰ ĐỘNG trong cùng transaction:
 *    tạo GreenEvaluation version mới (<<include>> tính Green Score), sản phẩm PENDING_REVIEW → ACTIVE.
 */
@Injectable()
export class CertificationModerationService {
  constructor(
    private readonly db: PrismaService,
    private readonly evaluations: GreenEvaluationService,
  ) {}

  /** Hàng đợi: sản phẩm chờ duyệt, hoặc đang bán/ẩn nhưng có hồ sơ xanh bổ sung chờ duyệt. Cũ nhất trước. */
  async queue(query: ModerationQueueFilterDto): Promise<Paged<ModerationQueueItem>> {
    const { page, limit, skip, take } = pageArgs(query);
    const term = query.search && escapeLike(query.search);
    const where: Prisma.ProductWhereInput = {
      ...(term && { AND: { OR: [{ name: { contains: term } }, { shop: { name: { contains: term } } }] } }),
      OR: [
        { status: 'PENDING_REVIEW' },
        {
          status: { in: ['ACTIVE', 'HIDDEN'] },
          OR: [
            { certifications: { some: { currentVersion: true, verificationStatus: 'PENDING' } } },
            { greenEvidences: { some: { verificationStatus: 'PENDING' } } },
            { greenClaims: { some: { status: 'PENDING' } } },
          ],
        },
      ],
    };
    const [total, rows] = await this.db.$transaction([
      this.db.product.count({ where }),
      this.db.product.findMany({
        where,
        select: {
          id: true,
          name: true,
          status: true,
          greenScore: true,
          suspendedReason: true,
          createdAt: true,
          shop: { select: { id: true, name: true } },
          images: { select: { imageUrl: true }, orderBy: { sortOrder: 'asc' }, take: 1 },
          _count: { select: pendingCount },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip,
        take,
      }),
    ]);
    return {
      items: rows.map(({ images, _count, greenScore, ...row }) => ({
        ...row,
        greenScore: decimalToNumber(greenScore),
        imageUrl: images[0]?.imageUrl ?? null,
        pending: {
          certifications: _count.certifications,
          evidences: _count.greenEvidences,
          claims: _count.greenClaims,
        },
      })),
      meta: pageMeta(total, page, limit),
    };
  }

  reviewCertification(actor: AuthenticatedUser, id: string, dto: ReviewGreenItemDto, now = new Date()) {
    return this.db.$transaction(async (tx) => {
      const productId = await this.productOf(tx.productCertification.findUnique({ where: { id }, select: { productId: true } }), 'chứng nhận');
      await this.lockReviewable(tx, productId);
      const item = await tx.productCertification.findUnique({
        where: { id },
        select: { verificationStatus: true, expiresAt: true, currentVersion: true },
      });
      if (!item) throw new NotFoundException('Không tìm thấy hồ sơ chứng nhận');
      if (!item.currentVersion) throw new ConflictException('Chỉ kiểm duyệt được phiên bản chứng nhận hiện tại');
      this.assertPending(item.verificationStatus);
      if (dto.decision === 'APPROVED' && item.expiresAt.getTime() <= now.getTime()) {
        throw new BadRequestException('Chứng nhận đã hết hạn nên không thể duyệt. Hãy từ chối để Seller nộp lại');
      }
      const updated = await tx.productCertification.update({
        where: { id },
        data: {
          verificationStatus: dto.decision,
          verifiedById: actor.userId,
          verifiedAt: now,
          reviewNote: dto.reviewNote ?? null,
        },
        select: certificationItemSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_CERT_REVIEW,
        entityType: 'ProductCertification',
        entityId: id,
        oldValue: { verificationStatus: 'PENDING' },
        newValue: { verificationStatus: dto.decision, productId },
        note: dto.reviewNote ?? null,
      });
      const round = await this.finishRoundIfDone(tx, productId, actor, now);
      return { item: toCertificationItem(updated, now) as CertificationItem, round };
    }, { isolationLevel: 'ReadCommitted' });
  }

  reviewEvidence(actor: AuthenticatedUser, id: string, dto: ReviewGreenEvidenceDto, now = new Date()) {
    if (dto.decision !== 'APPROVED' && dto.score !== undefined) {
      throw new BadRequestException('Chỉ có thể chấm điểm khi duyệt minh chứng');
    }
    const verifiedScore = dto.score ?? null;
    return this.db.$transaction(async (tx) => {
      const productId = await this.productOf(tx.productGreenEvidence.findUnique({ where: { id }, select: { productId: true } }), 'minh chứng');
      await this.lockReviewable(tx, productId);
      const item = await tx.productGreenEvidence.findUniqueOrThrow({
        where: { id },
        select: { verificationStatus: true, validTo: true },
      });
      this.assertPending(item.verificationStatus);
      if (dto.decision === 'APPROVED' && item.validTo.getTime() <= now.getTime()) {
        throw new BadRequestException('Minh chứng đã hết hiệu lực nên không thể duyệt. Hãy từ chối để Seller nộp lại');
      }
      const updated = await tx.productGreenEvidence.update({
        where: { id },
        data: {
          verificationStatus: dto.decision,
          reviewedById: actor.userId,
          reviewedAt: now,
          reviewNote: dto.reviewNote ?? null,
          verifiedScore,
        },
        select: evidenceItemSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_EVIDENCE_REVIEW,
        entityType: 'ProductGreenEvidence',
        entityId: id,
        oldValue: { verificationStatus: 'PENDING' },
        newValue: { verificationStatus: dto.decision, productId, verifiedScore },
        note: dto.reviewNote ?? null,
      });
      const round = await this.finishRoundIfDone(tx, productId, actor, now);
      return { item: toEvidenceItem(updated, now) as EvidenceItem, round };
    }, { isolationLevel: 'ReadCommitted' });
  }

  reviewClaim(actor: AuthenticatedUser, id: string, dto: ReviewGreenClaimDto, now = new Date()) {
    return this.db.$transaction(async (tx) => {
      const productId = await this.productOf(tx.greenClaim.findUnique({ where: { id }, select: { productId: true } }), 'tuyên bố xanh');
      await this.lockReviewable(tx, productId);
      const item = await tx.greenClaim.findUniqueOrThrow({ where: { id }, select: { status: true } });
      this.assertPending(item.status);
      const updated = await tx.greenClaim.update({
        where: { id },
        data: {
          status: dto.decision,
          reviewedById: actor.userId,
          reviewedAt: now,
          reviewNote: dto.reviewNote ?? null,
        },
        select: claimItemSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_CLAIM_REVIEW,
        entityType: 'GreenClaim',
        entityId: id,
        oldValue: { status: 'PENDING' },
        newValue: { status: dto.decision, productId },
        note: dto.reviewNote ?? null,
      });
      const round = await this.finishRoundIfDone(tx, productId, actor, now);
      return { item: updated as ClaimItem, round };
    }, { isolationLevel: 'ReadCommitted' });
  }

  /**
   * Hoàn tất lượt duyệt thủ công — dùng khi sản phẩm gửi duyệt lại mà không có hồ sơ mới (vd. sau khi bị tạm gỡ),
   * hoặc Staff muốn tính lại điểm. Còn hồ sơ PENDING → 409.
   */
  complete(actor: AuthenticatedUser, productId: string, now = new Date()): Promise<ReviewRound> {
    return this.db.$transaction(async (tx) => {
      await this.lockReviewable(tx, productId);
      const remaining = await this.pendingTotal(tx, productId);
      if (remaining > 0) {
        throw new ConflictException(`Còn ${remaining} hồ sơ xanh chưa được duyệt`);
      }
      return this.finishRound(tx, productId, actor, now);
    }, { isolationLevel: 'ReadCommitted' });
  }

  /**
   * GS-11: mọi nhánh duyệt chạy ReadCommitted và đếm hồ sơ chờ SAU khi giữ khóa sản phẩm. Với REPEATABLE READ,
   * snapshot mở từ lần đọc đầu (trước khi chờ khóa) nên bên duyệt sau vẫn thấy hồ sơ bên kia đang chờ và không ai
   * hoàn tất lượt duyệt.
   */
  private async finishRoundIfDone(
    tx: Prisma.TransactionClient,
    productId: string,
    actor: AuthenticatedUser,
    now: Date,
  ): Promise<ReviewRound> {
    const remaining = await this.pendingTotal(tx, productId);
    if (remaining > 0) {
      const { status } = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { status: true } });
      return { completed: false, remaining, productStatus: status, evaluation: null };
    }
    return this.finishRound(tx, productId, actor, now);
  }

  /** <<include>> Tính Green Score: GreenEvaluation mới; sản phẩm đang chờ duyệt được mở bán (ACTIVE). */
  private async finishRound(
    tx: Prisma.TransactionClient,
    productId: string,
    actor: AuthenticatedUser,
    now: Date,
  ): Promise<ReviewRound> {
    const evaluation = await this.evaluations.evaluate(tx, productId, actor.userId, now);
    const product = await tx.product.findUniqueOrThrow({
      where: { id: productId },
      select: { status: true, suspendedReason: true },
    });
    let productStatus = product.status;
    if (product.status === 'PENDING_REVIEW') {
      await tx.product.update({ where: { id: productId }, data: { status: 'ACTIVE', suspendedReason: null } });
      productStatus = 'ACTIVE';
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.PRODUCT_APPROVE,
        entityType: 'Product',
        entityId: productId,
        oldValue: { status: 'PENDING_REVIEW', suspendedReason: product.suspendedReason },
        newValue: { status: 'ACTIVE', evaluationVersion: evaluation.version, greenScore: evaluation.score },
      });
    }
    return { completed: true, remaining: 0, productStatus, evaluation };
  }

  private async pendingTotal(tx: Prisma.TransactionClient, productId: string): Promise<number> {
    const [certifications, evidences, claims] = await Promise.all([
      tx.productCertification.count({ where: { productId, currentVersion: true, verificationStatus: 'PENDING' } }),
      tx.productGreenEvidence.count({ where: { productId, verificationStatus: 'PENDING' } }),
      tx.greenClaim.count({ where: { productId, status: 'PENDING' } }),
    ]);
    return certifications + evidences + claims;
  }

  private async productOf(query: Promise<{ productId: string } | null>, label: string): Promise<string> {
    const row = await query;
    if (!row) throw new NotFoundException(`Không tìm thấy hồ sơ ${label}`);
    return row.productId;
  }

  private async lockReviewable(tx: Prisma.TransactionClient, productId: string) {
    await lockProduct(tx, productId);
    const { status } = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { status: true } });
    if (!REVIEWABLE.includes(status)) {
      throw new ConflictException(
        status === 'SUSPENDED'
          ? 'Sản phẩm đang bị tạm gỡ; chờ Seller khắc phục và gửi duyệt lại'
          : 'Sản phẩm chưa được gửi duyệt',
      );
    }
  }

  private assertPending(status: string) {
    if (status !== 'PENDING') throw new ConflictException('Hồ sơ đã được xử lý trước đó');
  }
}
