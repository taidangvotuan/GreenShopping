import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  certificateRecordSelect,
  toCertificationRecord,
} from './certification-record';
import type { SubmitCertificationDto } from './dto/submit-certification.dto';

export const MAX_CERTIFICATION_PDF_BYTES = 5 * 1024 * 1024;

export interface CertificationPdfUpload {
  readonly buffer: Buffer;
  readonly size: number;
}

function validateDocument(
  documentUrl: string | undefined,
  file: CertificationPdfUpload | undefined,
) {
  if (Boolean(documentUrl) === Boolean(file)) {
    throw new BadRequestException(
      'Mỗi loại chứng nhận chỉ nhận một tệp PDF hoặc một URL.',
    );
  }

  if (file) {
    if (file.size > MAX_CERTIFICATION_PDF_BYTES) {
      throw new PayloadTooLargeException(
        'Tệp PDF phải có dung lượng không quá 5 MiB.',
      );
    }
    const header = file.buffer.subarray(0, 12).toString('latin1');
    const trailer = file.buffer.subarray(-1024).toString('latin1');
    if (
      !/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(header) ||
      !/%%EOF[\t\n\f\r ]*$/.test(trailer)
    ) {
      throw new BadRequestException('Tệp chứng nhận phải là PDF hợp lệ.');
    }
    return { documentPdf: Uint8Array.from(file.buffer), documentUrl: null };
  }

  let url: URL;
  try {
    if (!documentUrl || !/^https?:\/\/[^\s\\]+$/i.test(documentUrl))
      throw new TypeError();
    url = new URL(documentUrl);
    if (!url.hostname || url.username || url.password) throw new TypeError();
  } catch {
    throw new BadRequestException(
      'URL chứng nhận phải là liên kết HTTP hoặc HTTPS hợp lệ.',
    );
  }
  return { documentUrl, documentPdf: null };
}

@Injectable()
export class CertificationsService {
  constructor(private readonly db: PrismaService) {}

  async seller(ownerId: string) {
    const [products, types, certificates] = await this.db.$transaction([
      this.db.product.findMany({
        where: { shop: { ownerId } },
        select: { id: true, name: true, shop: { select: { name: true } } },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      this.db.certification.findMany({
        select: { id: true, name: true, issuer: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      this.db.productCertification.findMany({
        where: { currentVersion: true, product: { shop: { ownerId } } },
        select: certificateRecordSelect,
        orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }],
      }),
    ]);
    return {
      products: products.map(({ id, name, shop }) => ({
        id,
        name,
        shopName: shop.name,
      })),
      types,
      certificates: certificates.map(toCertificationRecord),
    };
  }

  async submit(
    ownerId: string,
    productId: string,
    dto: SubmitCertificationDto,
    file?: CertificationPdfUpload,
  ) {
    const document = validateDocument(dto.documentUrl, file);
    const issuedAt = new Date(`${dto.issuedAt}T00:00:00Z`);
    const expiresAt = new Date(`${dto.expiresAt}T00:00:00Z`);
    if (expiresAt <= issuedAt) {
      throw new BadRequestException('Ngày hết hạn phải sau ngày cấp.');
    }

    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT product_id FROM product WHERE product_id = ${productId} FOR UPDATE`;
        const product = await tx.product.findFirst({
          where: { id: productId, shop: { ownerId } },
          select: { id: true },
        });
        if (!product)
          throw new NotFoundException('Không tìm thấy sản phẩm của bạn.');
        const type = await tx.certification.findUnique({
          where: { id: dto.certificationId },
          select: { id: true },
        });
        if (!type)
          throw new NotFoundException('Không tìm thấy loại chứng nhận.');

        const pair = { productId, certificationId: dto.certificationId };
        const previous = await tx.productCertification.findFirst({
          where: pair,
          orderBy: { versionNo: 'desc' },
          select: { versionNo: true },
        });
        await tx.productCertification.updateMany({
          where: { ...pair, currentVersion: true },
          data: { currentVersion: null },
        });
        const created = await tx.productCertification.create({
          data: {
            ...pair,
            ...document,
            certificateNumber: dto.certificateNumber,
            issuedAt,
            expiresAt,
            versionNo: (previous?.versionNo ?? 0) + 1,
          },
          select: certificateRecordSelect,
        });
        return toCertificationRecord(created);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async download(user: AuthenticatedUser, id: string): Promise<Uint8Array> {
    const isReviewer = user.roles.some(
      (role) => role === 'ADMIN' || role === 'STAFF',
    );
    const row = await this.db.productCertification.findUnique({
      where: {
        id,
        documentUrl: null,
        currentVersion: true,
        ...(isReviewer ? {} : { product: { shop: { ownerId: user.userId } } }),
      },
      select: { documentPdf: true },
    });
    if (!row?.documentPdf)
      throw new NotFoundException('Không tìm thấy tệp PDF của chứng nhận.');
    return row.documentPdf;
  }
}
