import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  GreenEvaluationService,
  lockProduct,
  type GreenScorePreview,
} from '../green-evaluation/green-evaluation.service';
import { GREEN_SCORE_GUIDANCE } from '../green-evaluation/green-score-rubric';
import { criterionWeightedScore, hasStarted } from '../green-evaluation/green-score';
import { todayInVietnam } from '../../auth-user/auth/auth.constants';
import {
  decimalToNumber,
  isAdmin,
  parseDateOnly,
  SHOP_PRODUCT_AUDIT,
  toDateOnly,
  writeAudit,
} from '../shop-product.shared';
import { validateCertificationDocument, type CertificationPdfUpload } from './certification-document';
import { resolveGreenDocument, type GreenDocumentMime, type GreenDocumentUpload } from './green-document';
import type {
  SubmitCertificationDto,
  SubmitClaimDto,
  SubmitEvidenceDto,
  UpdateClaimDto,
} from './dto/submit-certification.dto';

const user = { select: { id: true, fullName: true } } as const;

export const certificationItemSelect = {
  id: true,
  productId: true,
  certificationId: true,
  certificateNumber: true,
  issuedAt: true,
  expiresAt: true,
  documentUrl: true,
  verificationStatus: true,
  versionNo: true,
  currentVersion: true,
  submittedAt: true,
  verifiedAt: true,
  reviewNote: true,
  certification: { select: { name: true, issuer: true, standardCode: true, isActive: true } },
  verifiedBy: user,
} as const satisfies Prisma.ProductCertificationSelect;

export const evidenceItemSelect = {
  id: true,
  productId: true,
  documentUrl: true,
  documentMime: true,
  description: true,
  source: true,
  verificationStatus: true,
  submittedAt: true,
  validFrom: true,
  validTo: true,
  reviewedAt: true,
  reviewNote: true,
  verifiedScore: true,
  criterion: {
    select: { id: true, code: true, name: true, ruleVersion: true, isActive: true, isRequired: true },
  },
  reviewedBy: user,
} as const satisfies Prisma.ProductGreenEvidenceSelect;

export const claimItemSelect = {
  id: true,
  productId: true,
  claimType: true,
  claimTitle: true,
  claimContent: true,
  evidenceUrl: true,
  evidenceMime: true,
  status: true,
  submittedAt: true,
  reviewedAt: true,
  reviewNote: true,
  reviewedBy: user,
  submittedBy: user,
} as const satisfies Prisma.GreenClaimSelect;

type CertificationRow = Prisma.ProductCertificationGetPayload<{ select: typeof certificationItemSelect }>;
type EvidenceRow = Prisma.ProductGreenEvidenceGetPayload<{ select: typeof evidenceItemSelect }>;
export type ClaimItem = Prisma.GreenClaimGetPayload<{ select: typeof claimItemSelect }>;

export type CertificationItem = Omit<CertificationRow, 'issuedAt' | 'expiresAt'> & {
  issuedAt: string;
  expiresAt: string;
  documentType: 'URL' | 'PDF';
  /** expires_at <= hiện tại (dù trạng thái lưu là gì) */
  isExpired: boolean;
};
export type EvidenceItem = Omit<EvidenceRow, 'validFrom' | 'validTo'> & {
  validFrom: string;
  validTo: string;
  /** URL: mở documentUrl; FILE: tải qua GET /green-documents/evidences/:id (documentMime cho biết PDF hay ảnh) */
  documentType: 'URL' | 'FILE';
  isExpired: boolean;
  /** Chưa đến ngày valid_from (theo lịch Việt Nam): chưa được tính vào Green Score công bố */
  isUpcoming: boolean;
  scoreGuidance: string | null;
};

export const toCertificationItem = (row: CertificationRow, now: Date): CertificationItem => ({
  ...row,
  issuedAt: toDateOnly(row.issuedAt),
  expiresAt: toDateOnly(row.expiresAt),
  documentType: row.documentUrl === null ? 'PDF' : 'URL',
  isExpired: row.expiresAt.getTime() <= now.getTime(),
});

export const toEvidenceItem = (row: EvidenceRow, now: Date): EvidenceItem => ({
  ...row,
  validFrom: toDateOnly(row.validFrom),
  validTo: toDateOnly(row.validTo),
  documentType: row.documentUrl === null ? 'FILE' : 'URL',
  isExpired: row.validTo.getTime() <= now.getTime(),
  isUpcoming: !hasStarted(row, now),
  scoreGuidance: Object.hasOwn(GREEN_SCORE_GUIDANCE, row.criterion.code)
    ? GREEN_SCORE_GUIDANCE[row.criterion.code] ?? null
    : null,
});

export interface StoredGreenDocument {
  file: Uint8Array;
  mime: GreenDocumentMime;
}

/** Staff/Admin đọc mọi hồ sơ; Seller chỉ đọc hồ sơ thuộc shop của mình. */
const ownerScope = (user: AuthenticatedUser) =>
  user.roles.some((role) => role === 'STAFF' || role === 'ADMIN')
    ? {}
    : { product: { shop: { ownerId: user.userId } } };

const dossierSelect = {
  id: true,
  shopId: true,
  categoryId: true,
  name: true,
  description: true,
  price: true,
  stock: true,
  weightGrams: true,
  status: true,
  greenScore: true,
  greenEvaluationStatus: true,
  suspendedReason: true,
  createdAt: true,
  category: { select: { id: true, name: true, slug: true } },
  images: { select: { id: true, imageUrl: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } },
  shop: {
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      owner: { select: { id: true, fullName: true, email: true } },
    },
  },
  certifications: {
    select: certificationItemSelect,
    orderBy: [{ submittedAt: 'desc' }, { versionNo: 'desc' }],
  },
  greenEvidences: { select: evidenceItemSelect, orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }] },
  greenClaims: { select: claimItemSelect, orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }] },
  greenEvaluations: {
    orderBy: { version: 'desc' },
    take: 10,
    select: {
      id: true,
      version: true,
      score: true,
      status: true,
      explanation: true,
      evaluatedAt: true,
      evaluatedBy: user,
      details: {
        select: {
          score: true,
          weightSnapshot: true,
          result: true,
          explanation: true,
          evidenceId: true,
          criterion: { select: { id: true, code: true, name: true, ruleVersion: true } },
        },
      },
    },
  },
} as const satisfies Prisma.ProductSelect;
type DossierRow = Prisma.ProductGetPayload<{ select: typeof dossierSelect }>;

export interface ProductDossier {
  product: Omit<
    DossierRow,
    'price' | 'greenScore' | 'certifications' | 'greenEvidences' | 'greenClaims' | 'greenEvaluations' | 'shop'
  > & { price: string; greenScore: number | null };
  shop: DossierRow['shop'];
  certifications: CertificationItem[];
  evidences: EvidenceItem[];
  claims: ClaimItem[];
  evaluations: {
    id: string;
    version: number;
    score: number | null;
    status: string;
    explanation: string;
    evaluatedAt: Date;
    evaluatedBy: { id: string; fullName: string } | null;
    details: {
      criterionId: string;
      code: string;
      name: string;
      ruleVersion: number;
      weight: number;
      score: number;
      weightedScore: number;
      result: string;
      explanation: string | null;
      evidenceId: string | null;
    }[];
  }[];
  pending: { certifications: number; evidences: number; claims: number; total: number };
  preview: GreenScorePreview;
}

export type AlertType = 'PRODUCT_SUSPENDED' | 'REJECTED' | 'NEEDS_INFO' | 'EXPIRED' | 'EXPIRING_SOON';
export interface GreenAlert {
  productId: string;
  productName: string;
  shopName: string;
  type: AlertType;
  itemType: 'PRODUCT' | 'CERTIFICATION' | 'EVIDENCE' | 'CLAIM';
  itemId: string;
  title: string;
  note: string | null;
  /** Hạn hiệu lực (YYYY-MM-DD) với cảnh báo hết hạn */
  date: string | null;
}

/** Cảnh báo sắp hết hạn trước bao nhiêu ngày (FR-25: "hiển thị cảnh báo để Seller nộp lại hồ sơ"). */
export const EXPIRING_SOON_DAYS = 30;
const DAY_MS = 86_400_000;

/** Phạm vi chủ shop — ADMIN được thao tác hỗ trợ mọi shop (khớp ShopOwnershipGuard). */
export const ownedProductWhere = (productId: string, actor: AuthenticatedUser): Prisma.ProductWhereInput => ({
  id: productId,
  shop: isAdmin(actor) ? undefined : { ownerId: actor.userId },
});

/**
 * UC-11 (<<extend>> khai báo hồ sơ xanh) + phần hiển thị hồ sơ dùng chung cho UC-09:
 *  - ProductCertification: version_no tăng khi nộp lại cùng loại chứng nhận; một hồ sơ PENDING mỗi loại.
 *  - ProductGreenEvidence: mỗi tiêu chí (theo mã) tối đa một hồ sơ PENDING; tiêu chí phải thuộc bộ đang áp dụng.
 *  - GreenClaim: PENDING → (Staff) APPROVED/REJECTED/NEEDS_INFO; Seller sửa NEEDS_INFO → PENDING, hoặc rút WITHDRAWN.
 * Mọi thao tác ghi khóa dòng product → tuần tự với lượt duyệt của Staff và tác vụ hết hạn.
 */
@Injectable()
export class GreenDossierService {
  constructor(
    private readonly db: PrismaService,
    private readonly evaluations: GreenEvaluationService,
  ) {}

  async dossier(productId: string, now = new Date()): Promise<ProductDossier> {
    const row = await this.db.product.findUnique({ where: { id: productId }, select: dossierSelect });
    if (!row) throw new NotFoundException('Không tìm thấy sản phẩm');
    const { certifications, greenEvidences, greenClaims, greenEvaluations, shop, price, greenScore, ...product } =
      row;
    const pending = {
      certifications: certifications.filter((item) => item.currentVersion && item.verificationStatus === 'PENDING').length,
      evidences: greenEvidences.filter((item) => item.verificationStatus === 'PENDING').length,
      claims: greenClaims.filter((item) => item.status === 'PENDING').length,
      total: 0,
    };
    pending.total = pending.certifications + pending.evidences + pending.claims;
    return {
      product: { ...product, price: price.toString(), greenScore: decimalToNumber(greenScore) },
      shop,
      certifications: certifications.map((item) => toCertificationItem(item, now)),
      evidences: greenEvidences.map((item) => toEvidenceItem(item, now)),
      claims: greenClaims,
      evaluations: greenEvaluations.map((evaluation) => ({
        id: evaluation.id,
        version: evaluation.version,
        score: decimalToNumber(evaluation.score),
        status: evaluation.status,
        explanation: evaluation.explanation,
        evaluatedAt: evaluation.evaluatedAt,
        evaluatedBy: evaluation.evaluatedBy,
        details: evaluation.details
          .map((detail) => ({
            criterionId: detail.criterion.id,
            code: detail.criterion.code,
            name: detail.criterion.name,
            ruleVersion: detail.criterion.ruleVersion,
            weight: Number(detail.weightSnapshot),
            score: Number(detail.score),
            weightedScore: criterionWeightedScore(Number(detail.score), Number(detail.weightSnapshot)),
            result: detail.result,
            explanation: detail.explanation,
            evidenceId: detail.evidenceId,
          }))
          .sort((a, b) => a.code.localeCompare(b.code)),
      })),
      pending,
      preview: await this.evaluations.preview(productId, now),
    };
  }

  // ------------------------------------------------------------------ ProductCertification
  async submitCertification(
    actor: AuthenticatedUser,
    productId: string,
    dto: SubmitCertificationDto,
    file?: CertificationPdfUpload,
    now = new Date(),
  ): Promise<CertificationItem> {
    const document = validateCertificationDocument(dto.documentUrl, file);
    const issuedAt = parseDateOnly(dto.issuedAt)!;
    const expiresAt = parseDateOnly(dto.expiresAt)!;
    if (expiresAt <= issuedAt) throw new BadRequestException('Ngày hết hạn phải sau ngày cấp');
    if (issuedAt.getTime() > now.getTime()) throw new BadRequestException('Ngày cấp không được ở tương lai');
    if (expiresAt.getTime() <= now.getTime()) {
      throw new BadRequestException('Chứng nhận đã hết hạn, không thể khai báo');
    }

    return this.db.$transaction(async (tx) => {
      await this.lockOwned(tx, productId, actor);
      const type = await tx.certification.findUnique({
        where: { id: dto.certificationId },
        select: { isActive: true, name: true },
      });
      if (!type?.isActive) {
        throw new BadRequestException('Loại chứng nhận không tồn tại hoặc đã ngưng sử dụng');
      }
      const pair = { productId, certificationId: dto.certificationId };
      const current = await tx.productCertification.findFirst({
        where: { ...pair, currentVersion: true },
        select: { id: true, verificationStatus: true },
      });
      if (current?.verificationStatus === 'PENDING') {
        throw new ConflictException(
          `Chứng nhận ${type.name} đang có hồ sơ chờ duyệt. Hãy rút hồ sơ cũ trước khi nộp bản mới`,
        );
      }
      const latest = await tx.productCertification.findFirst({
        where: pair,
        orderBy: { versionNo: 'desc' },
        select: { versionNo: true },
      });
      if (current) {
        await tx.productCertification.update({ where: { id: current.id }, data: { currentVersion: null } });
      }
      const versionNo = (latest?.versionNo ?? 0) + 1;
      const created = await tx.productCertification.create({
        data: {
          ...pair,
          ...document,
          certificateNumber: dto.certificateNumber,
          issuedAt,
          expiresAt,
          currentVersion: true,
          versionNo,
          submittedAt: now,
        },
        select: certificationItemSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_CERT_SUBMIT,
        entityType: 'ProductCertification',
        entityId: created.id,
        newValue: {
          productId,
          certificationId: dto.certificationId,
          certificateNumber: dto.certificateNumber,
          versionNo,
          expiresAt: dto.expiresAt,
        },
      });
      return toCertificationItem(created, now);
    });
  }

  withdrawCertification(actor: AuthenticatedUser, productId: string, itemId: string) {
    return this.db.$transaction(async (tx) => {
      await this.lockOwned(tx, productId, actor);
      const item = await tx.productCertification.findFirst({
        where: { id: itemId, productId, currentVersion: true },
        select: { verificationStatus: true, certificationId: true, certificateNumber: true, versionNo: true },
      });
      if (!item) throw new NotFoundException('Không tìm thấy hồ sơ chứng nhận');
      if (item.verificationStatus !== 'PENDING') {
        throw new ConflictException('Chỉ rút được hồ sơ đang chờ duyệt');
      }
      await tx.productCertification.delete({ where: { id: itemId } });
      const previous = await tx.productCertification.findFirst({
        where: { productId, certificationId: item.certificationId, verificationStatus: { not: 'PENDING' } },
        orderBy: { versionNo: 'desc' },
        select: { id: true },
      });
      if (previous) {
        await tx.productCertification.update({ where: { id: previous.id }, data: { currentVersion: true } });
      }
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_CERT_WITHDRAW,
        entityType: 'ProductCertification',
        entityId: itemId,
        oldValue: { productId, certificateNumber: item.certificateNumber, versionNo: item.versionNo },
      });
      return { id: itemId };
    });
  }

  // ------------------------------------------------------------------ ProductGreenEvidence
  async submitEvidence(
    actor: AuthenticatedUser,
    productId: string,
    dto: SubmitEvidenceDto,
    upload?: GreenDocumentUpload,
    now = new Date(),
  ): Promise<EvidenceItem> {
    const document = resolveGreenDocument(dto.documentUrl, upload);
    if (!document) throw new BadRequestException('Cần một tài liệu minh chứng: URL hoặc tệp PDF/ảnh.');
    const validFrom = parseDateOnly(dto.validFrom)!;
    const validTo = parseDateOnly(dto.validTo)!;
    // Ngày bắt đầu hiệu lực: từ hôm nay (giờ Việt Nam) trở đi; ngày tương lai thì minh chứng được tính vào điểm
    // công bố từ ngày đó (tác vụ định kỳ tự tính lại), điểm dự kiến tính ngay.
    if (dto.validFrom < todayInVietnam(now)) {
      throw new BadRequestException('Ngày bắt đầu hiệu lực phải từ hôm nay trở đi');
    }
    if (validTo <= validFrom) throw new BadRequestException('Ngày hết hiệu lực phải sau ngày bắt đầu');
    if (validTo.getTime() <= now.getTime()) {
      throw new BadRequestException('Minh chứng đã hết hiệu lực, không thể khai báo');
    }

    return this.db.$transaction(async (tx) => {
      await this.lockOwned(tx, productId, actor);
      const criterion = await tx.greenCriterion.findUnique({
        where: { id: dto.criterionId },
        select: { code: true, name: true, isActive: true },
      });
      if (!criterion?.isActive) {
        throw new BadRequestException('Tiêu chí không tồn tại hoặc không thuộc bộ tiêu chí đang áp dụng');
      }
      const pending = await tx.productGreenEvidence.findFirst({
        where: { productId, verificationStatus: 'PENDING', criterion: { code: criterion.code } },
        select: { id: true },
      });
      if (pending) {
        throw new ConflictException(
          `Tiêu chí "${criterion.name}" đang có minh chứng chờ duyệt. Hãy rút minh chứng cũ trước khi nộp bản mới`,
        );
      }
      const created = await tx.productGreenEvidence.create({
        data: {
          productId,
          criterionId: dto.criterionId,
          documentUrl: document.url,
          documentFile: document.file,
          documentMime: document.mime,
          description: dto.description || null,
          source: dto.source || null,
          validFrom,
          validTo,
          submittedAt: now,
        },
        select: evidenceItemSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_EVIDENCE_SUBMIT,
        entityType: 'ProductGreenEvidence',
        entityId: created.id,
        newValue: {
          productId,
          criterionCode: criterion.code,
          validFrom: dto.validFrom,
          validTo: dto.validTo,
          documentType: document.file ? 'FILE' : 'URL',
        },
      });
      return toEvidenceItem(created, now);
    });
  }

  withdrawEvidence(actor: AuthenticatedUser, productId: string, itemId: string) {
    return this.db.$transaction(async (tx) => {
      await this.lockOwned(tx, productId, actor);
      const item = await tx.productGreenEvidence.findFirst({
        where: { id: itemId, productId },
        select: { verificationStatus: true, criterion: { select: { code: true } } },
      });
      if (!item) throw new NotFoundException('Không tìm thấy minh chứng');
      if (item.verificationStatus !== 'PENDING') {
        throw new ConflictException('Chỉ rút được minh chứng đang chờ duyệt');
      }
      await tx.productGreenEvidence.delete({ where: { id: itemId } });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_EVIDENCE_WITHDRAW,
        entityType: 'ProductGreenEvidence',
        entityId: itemId,
        oldValue: { productId, criterionCode: item.criterion.code },
      });
      return { id: itemId };
    });
  }

  // ------------------------------------------------------------------ GreenClaim
  submitClaim(
    actor: AuthenticatedUser,
    productId: string,
    dto: SubmitClaimDto,
    upload?: GreenDocumentUpload,
    now = new Date(),
  ) {
    const evidence = resolveGreenDocument(dto.evidenceUrl, upload);
    return this.db.$transaction(async (tx) => {
      await this.lockOwned(tx, productId, actor);
      const created = await tx.greenClaim.create({
        data: {
          productId,
          submittedById: actor.userId,
          claimType: dto.claimType,
          claimTitle: dto.claimTitle,
          claimContent: dto.claimContent,
          evidenceUrl: evidence?.url ?? null,
          evidenceFile: evidence?.file ?? null,
          evidenceMime: evidence?.mime ?? null,
          submittedAt: now,
        },
        select: claimItemSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_CLAIM_SUBMIT,
        entityType: 'GreenClaim',
        entityId: created.id,
        newValue: { productId, claimType: dto.claimType, claimTitle: dto.claimTitle },
      });
      return created;
    });
  }

  /** Gửi URL hoặc tệp mới → thay tài liệu cũ (nguồn còn lại bị xóa); không gửi gì → giữ nguyên tài liệu. */
  updateClaim(
    actor: AuthenticatedUser,
    productId: string,
    itemId: string,
    dto: UpdateClaimDto,
    upload?: GreenDocumentUpload,
    now = new Date(),
  ) {
    const evidence = resolveGreenDocument(dto.evidenceUrl, upload);
    return this.db.$transaction(async (tx) => {
      await this.lockOwned(tx, productId, actor);
      const item = await tx.greenClaim.findFirst({
        where: { id: itemId, productId },
        select: { status: true, claimTitle: true, claimType: true },
      });
      if (!item) throw new NotFoundException('Không tìm thấy tuyên bố xanh');
      if (item.status !== 'PENDING' && item.status !== 'NEEDS_INFO') {
        throw new ConflictException('Chỉ sửa được tuyên bố đang chờ duyệt hoặc đang được yêu cầu bổ sung');
      }
      const updated = await tx.greenClaim.update({
        where: { id: itemId },
        data: {
          claimType: dto.claimType,
          claimTitle: dto.claimTitle,
          claimContent: dto.claimContent,
          ...(evidence && { evidenceUrl: evidence.url, evidenceFile: evidence.file, evidenceMime: evidence.mime }),
          status: 'PENDING',
          submittedAt: now,
        },
        select: claimItemSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_CLAIM_RESUBMIT,
        entityType: 'GreenClaim',
        entityId: itemId,
        oldValue: { status: item.status, claimType: item.claimType, claimTitle: item.claimTitle },
        newValue: { status: 'PENDING', claimType: updated.claimType, claimTitle: updated.claimTitle },
      });
      return updated;
    });
  }

  // ------------------------------------------------------------------ Tệp minh chứng (riêng tư)
  /** Chủ shop của sản phẩm hoặc Staff/Admin; người khác nhận 404 như khi tệp không tồn tại. */
  async readEvidenceDocument(user: AuthenticatedUser, id: string): Promise<StoredGreenDocument> {
    const row = await this.db.productGreenEvidence.findFirst({
      where: { id, documentUrl: null, ...ownerScope(user) },
      select: { documentFile: true, documentMime: true },
    });
    if (!row?.documentFile || !row.documentMime) throw new NotFoundException('Không tìm thấy tệp minh chứng');
    return { file: row.documentFile, mime: row.documentMime as GreenDocumentMime };
  }

  async readClaimDocument(user: AuthenticatedUser, id: string): Promise<StoredGreenDocument> {
    const row = await this.db.greenClaim.findFirst({
      where: { id, evidenceUrl: null, ...ownerScope(user) },
      select: { evidenceFile: true, evidenceMime: true },
    });
    if (!row?.evidenceFile || !row.evidenceMime) throw new NotFoundException('Không tìm thấy tệp minh chứng');
    return { file: row.evidenceFile, mime: row.evidenceMime as GreenDocumentMime };
  }

  withdrawClaim(actor: AuthenticatedUser, productId: string, itemId: string) {
    return this.db.$transaction(async (tx) => {
      await this.lockOwned(tx, productId, actor);
      const item = await tx.greenClaim.findFirst({
        where: { id: itemId, productId },
        select: { status: true },
      });
      if (!item) throw new NotFoundException('Không tìm thấy tuyên bố xanh');
      if (item.status === 'WITHDRAWN' || item.status === 'REJECTED') {
        throw new ConflictException('Tuyên bố đã bị từ chối hoặc đã rút trước đó');
      }
      const updated = await tx.greenClaim.update({
        where: { id: itemId },
        data: { status: 'WITHDRAWN' },
        select: claimItemSelect,
      });
      await writeAudit(tx, {
        actorUserId: actor.userId,
        action: SHOP_PRODUCT_AUDIT.GREEN_CLAIM_WITHDRAW,
        entityType: 'GreenClaim',
        entityId: itemId,
        oldValue: { status: item.status },
        newValue: { status: 'WITHDRAWN' },
      });
      return updated;
    });
  }

  // ------------------------------------------------------------------ Cảnh báo cho Seller
  /**
   * Hồ sơ cần xử lý trên mọi shop của Seller: sản phẩm bị tạm gỡ, hồ sơ mới nhất bị từ chối / hết hạn /
   * sắp hết hạn (≤ 30 ngày), tuyên bố bị từ chối hoặc cần bổ sung. Hồ sơ cũ đã có bản nộp mới thay thế bị bỏ qua.
   */
  async alerts(actor: AuthenticatedUser, now = new Date()): Promise<GreenAlert[]> {
    const products = await this.db.product.findMany({
      where: { shop: { ownerId: actor.userId } },
      select: {
        id: true,
        name: true,
        status: true,
        suspendedReason: true,
        shop: { select: { name: true } },
        certifications: {
          where: { currentVersion: true },
          select: {
            id: true,
            verificationStatus: true,
            expiresAt: true,
            reviewNote: true,
            certification: { select: { name: true } },
          },
        },
        greenEvidences: {
          select: {
            id: true,
            verificationStatus: true,
            validTo: true,
            reviewNote: true,
            submittedAt: true,
            criterion: { select: { code: true, name: true } },
          },
        },
        greenClaims: {
          where: { status: { in: ['REJECTED', 'NEEDS_INFO'] } },
          select: { id: true, claimTitle: true, status: true, reviewNote: true },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    const soon = now.getTime() + EXPIRING_SOON_DAYS * DAY_MS;
    const alerts: GreenAlert[] = [];
    for (const product of products) {
      const base = { productId: product.id, productName: product.name, shopName: product.shop.name };
      if (product.status === 'SUSPENDED') {
        alerts.push({
          ...base,
          type: 'PRODUCT_SUSPENDED',
          itemType: 'PRODUCT',
          itemId: product.id,
          title: 'Sản phẩm bị tạm gỡ do vi phạm',
          note: product.suspendedReason,
          date: null,
        });
      }

      for (const item of product.certifications) {
        const type = this.alertType(item.verificationStatus, item.expiresAt, now, soon);
        if (!type) continue;
        alerts.push({
          ...base,
          type,
          itemType: 'CERTIFICATION',
          itemId: item.id,
          title: `Chứng nhận ${item.certification.name}`,
          note: item.reviewNote,
          date: toDateOnly(item.expiresAt),
        });
      }

      const latestEvidence = new Map<string, (typeof product.greenEvidences)[number]>();
      for (const item of product.greenEvidences) {
        const current = latestEvidence.get(item.criterion.code);
        if (!current || item.submittedAt > current.submittedAt) latestEvidence.set(item.criterion.code, item);
      }
      for (const item of latestEvidence.values()) {
        const type = this.alertType(item.verificationStatus, item.validTo, now, soon);
        if (!type) continue;
        alerts.push({
          ...base,
          type,
          itemType: 'EVIDENCE',
          itemId: item.id,
          title: `Minh chứng tiêu chí ${item.criterion.name}`,
          note: item.reviewNote,
          date: toDateOnly(item.validTo),
        });
      }

      for (const claim of product.greenClaims) {
        alerts.push({
          ...base,
          type: claim.status === 'NEEDS_INFO' ? 'NEEDS_INFO' : 'REJECTED',
          itemType: 'CLAIM',
          itemId: claim.id,
          title: `Tuyên bố "${claim.claimTitle}"`,
          note: claim.reviewNote,
          date: null,
        });
      }
    }
    return alerts;
  }

  private alertType(status: string, until: Date, now: Date, soon: number): AlertType | null {
    if (status === 'REJECTED') return 'REJECTED';
    if (status === 'EXPIRED' || (status === 'APPROVED' && until.getTime() <= now.getTime())) return 'EXPIRED';
    if (status === 'APPROVED' && until.getTime() <= soon) return 'EXPIRING_SOON';
    return null;
  }

  /** Khóa dòng product rồi kiểm tra quyền sở hữu (404 nếu không thuộc shop của người gọi). */
  private async lockOwned(tx: Prisma.TransactionClient, productId: string, actor: AuthenticatedUser) {
    await lockProduct(tx, productId);
    const owned = await tx.product.findFirst({
      where: ownedProductWhere(productId, actor),
      select: { id: true, status: true },
    });
    if (!owned) throw new NotFoundException('Không tìm thấy sản phẩm trong shop của bạn');
    return owned;
  }
}
