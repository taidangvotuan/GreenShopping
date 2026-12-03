import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';

/**
 * ProductImage theo thứ tự hiển thị: sort_order = vị trí trong mảng (0 = ảnh chính).
 * Thay thế TOÀN BỘ trong transaction của thao tác cập nhật sản phẩm → UNIQUE(product_id, sort_order) không xung đột.
 * Chưa có lưu trữ tệp (StorageModule trống): ảnh là URL http(s) hoặc đường dẫn tĩnh của frontend.
 */
@Injectable()
export class ProductImagesService {
  async replace(tx: Prisma.TransactionClient, productId: string, urls: string[]): Promise<void> {
    await tx.productImage.deleteMany({ where: { productId } });
    if (!urls.length) return;
    await tx.productImage.createMany({
      data: urls.map((imageUrl, sortOrder) => ({ productId, imageUrl, sortOrder })),
    });
  }
}
