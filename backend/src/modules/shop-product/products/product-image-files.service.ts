import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { detectGreenDocumentMime } from '../certifications/green-document';

/**
 * Ảnh sản phẩm Seller tải lên từ máy (bảng product_image_file). Ảnh công khai qua GET /api/product-images/:id;
 * ProductImage.image_url lưu đường dẫn tương đối `/api/product-images/<id>` (frontend chuyển tiếp về backend),
 * nên bảng product_image, ảnh chụp trong order_item và cách nhập URL cũ không đổi.
 */
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;

export const PRODUCT_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ProductImageMime = (typeof PRODUCT_IMAGE_MIMES)[number];

export const PRODUCT_IMAGE_PATH_PREFIX = '/api/product-images/';
const UPLOADED_IMAGE_PATH = /^\/api\/product-images\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Giới hạn multer: một tệp, không trường văn bản; +1 byte để trả 413 rõ ràng thay vì lỗi multer chung chung. */
export const productImageUploadLimits = {
  files: 1,
  fields: 0,
  parts: 1,
  fileSize: MAX_PRODUCT_IMAGE_BYTES + 1,
};

export interface ProductImageUpload {
  readonly buffer: Buffer;
  readonly size: number;
}

export interface UploadedProductImage {
  id: string;
  /** Giá trị đưa vào `images` khi tạo/cập nhật sản phẩm */
  url: string;
  mime: ProductImageMime;
  byteSize: number;
}

export interface StoredProductImage {
  mime: ProductImageMime;
  data: Uint8Array;
}

const isProductImageMime = (value: string | null): value is ProductImageMime =>
  (PRODUCT_IMAGE_MIMES as readonly string[]).includes(value ?? '');

/** Trích id ảnh đã tải lên từ đường dẫn `/api/product-images/<id>`; URL khác → null. */
export function uploadedImageId(url: string): string | null {
  return UPLOADED_IMAGE_PATH.exec(url)?.[1]?.toLowerCase() ?? null;
}

@Injectable()
export class ProductImageFilesService {
  constructor(private readonly db: PrismaService) {}

  async upload(actor: AuthenticatedUser, file: ProductImageUpload | undefined): Promise<UploadedProductImage> {
    if (!file) throw new BadRequestException('Vui lòng chọn một tệp ảnh (trường `image`).');
    if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
      throw new PayloadTooLargeException('Ảnh sản phẩm phải có dung lượng không quá 5 MiB.');
    }
    // Loại tệp theo chữ ký đầu tệp — không tin tên tệp hay MIME trình duyệt gửi
    const mime = detectGreenDocumentMime(file.buffer);
    if (!isProductImageMime(mime)) {
      throw new BadRequestException('Ảnh sản phẩm phải là tệp JPEG, PNG hoặc WebP hợp lệ.');
    }
    const created = await this.db.productImageFile.create({
      data: { uploadedById: actor.userId, mime, byteSize: file.size, data: Uint8Array.from(file.buffer) },
      select: { id: true },
    });
    return { id: created.id, url: `${PRODUCT_IMAGE_PATH_PREFIX}${created.id}`, mime, byteSize: file.size };
  }

  async read(id: string): Promise<StoredProductImage> {
    const row = await this.db.productImageFile.findUnique({ where: { id }, select: { mime: true, data: true } });
    if (!row || !isProductImageMime(row.mime)) throw new NotFoundException('Không tìm thấy ảnh');
    return { mime: row.mime, data: row.data };
  }

  /** Ảnh dạng `/api/product-images/<id>` trong danh sách phải là ảnh đã tải lên thật (tránh lưu link hỏng). */
  static async assertUploadedImagesExist(tx: Prisma.TransactionClient, urls: string[]): Promise<void> {
    const ids = [...new Set(urls.map(uploadedImageId).filter((id): id is string => id !== null))];
    if (!ids.length) return;
    const found = await tx.productImageFile.count({ where: { id: { in: ids } } });
    if (found !== ids.length) {
      throw new BadRequestException('Có ảnh tải lên không tồn tại. Vui lòng tải lại ảnh từ máy.');
    }
  }
}
