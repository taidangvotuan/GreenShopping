import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { ProductImageFilesService } from './product-image-files.service';

/**
 * ProductImage theo thứ tự hiển thị: sort_order = vị trí trong mảng (0 = ảnh chính).
 * Thay thế TOÀN BỘ trong transaction của thao tác cập nhật sản phẩm → UNIQUE(product_id, sort_order) không xung đột.
 * Ảnh là URL http(s), đường dẫn tĩnh của frontend, hoặc ảnh Seller tải lên từ máy (`/api/product-images/<id>`,
 * phải tồn tại trong product_image_file).
 */
@Injectable()
export class ProductImagesService {
  async replace(tx: Prisma.TransactionClient, productId: string, urls: string[]): Promise<void> {
    await ProductImageFilesService.assertUploadedImagesExist(tx, urls);
    await tx.productImage.deleteMany({ where: { productId } });
    if (!urls.length) return;
    await tx.productImage.createMany({
      data: urls.map((imageUrl, sortOrder) => ({ productId, imageUrl, sortOrder })),
    });
  }
}
