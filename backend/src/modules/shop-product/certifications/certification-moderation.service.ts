import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  certificateRecordSelect,
  toCertificationRecord,
} from './certification-record';
import type { ReviewCertificationDto } from './dto/review-certification.dto';

@Injectable()
export class CertificationModerationService {
  constructor(private readonly db: PrismaService) {}

  async pending() {
    const rows = await this.db.productCertification.findMany({
      where: { currentVersion: true, verificationStatus: 'PENDING' },
      select: certificateRecordSelect,
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toCertificationRecord);
  }

  async review(actorUserId: string, id: string, dto: ReviewCertificationDto) {
    return this.db.$transaction(
      async (tx) => {
        const target = await tx.productCertification.findUnique({
          where: { id },
          select: { productId: true },
        });
        if (!target) throw new NotFoundException('Không tìm thấy chứng nhận.');

        // Cùng khóa với luồng nộp để quyết định chỉ áp dụng cho phiên bản đang hiện hành.
        await tx.$queryRaw`SELECT product_id FROM product WHERE product_id = ${target.productId} FOR UPDATE`;
        const current = await tx.productCertification.findUnique({
          where: { id },
          select: { ...certificateRecordSelect, currentVersion: true },
        });
        if (!current) throw new NotFoundException('Không tìm thấy chứng nhận.');
        const { currentVersion, ...record } = current;
        if (!currentVersion)
          throw new ConflictException('Chứng nhận đã có bản thay thế.');
        if (record.verificationStatus !== 'PENDING') {
          if (record.verificationStatus === dto.status)
            return toCertificationRecord(record);
          throw new ConflictException('Chứng nhận đã được xử lý.');
        }

        const reviewed = await tx.productCertification.update({
          where: { id },
          data: {
            verificationStatus: dto.status,
            verifiedAt: new Date(),
            verifiedById: actorUserId,
            reviewNote: dto.note ?? null,
          },
          select: certificateRecordSelect,
        });
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: 'CERTIFICATION_REVIEW',
            entityType: 'ProductCertification',
            entityId: id,
            oldValue: { verificationStatus: 'PENDING' },
            newValue: { verificationStatus: dto.status },
            note: dto.note,
          },
        });
        return toCertificationRecord(reviewed);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
