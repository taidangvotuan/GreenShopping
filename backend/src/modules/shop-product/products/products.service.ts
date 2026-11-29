import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { lockCustomer } from '../../cart-order/cart/cart.service';
import {
  PUBLIC_PRODUCT_WHERE,
  productDetailSelect,
  toPublicProductDetail,
  type PublicProductDetail,
} from './public-product';

export interface FavoriteToggleResult {
  productId: string;
  isFavorited: boolean;
  favoriteCount: number;
}

const NOT_PUBLIC_MESSAGE = 'Sản phẩm không còn kinh doanh hoặc không tồn tại.';

@Injectable()
export class ProductsService {
  constructor(private readonly db: PrismaService) {}

  /** Chi tiết công khai (FR-04): sản phẩm không ACTIVE hoặc shop không ACTIVE → 404 như không tồn tại. */
  async findPublic(id: string, viewerId?: string, now = new Date()): Promise<PublicProductDetail> {
    const row = await this.db.product.findFirst({
      where: { id, ...PUBLIC_PRODUCT_WHERE },
      select: productDetailSelect(now),
    });
    if (!row) throw new NotFoundException(NOT_PUBLIC_MESSAGE);
    const favorited = viewerId
      ? (await this.db.productFavorite.count({ where: { userId: viewerId, productId: id } })) > 0
      : false;
    return toPublicProductDetail(row, favorited);
  }

  /**
   * Thả tim / bỏ tim (toggle) trong MỘT transaction:
   *  - khóa dòng user (SELECT ... FOR UPDATE, như giỏ hàng) → các lần bấm đúp / nhiều tab của cùng người dùng
   *    chạy tuần tự, không deadlock khi cùng chèn product_favorite, kết quả luôn khớp số lần bấm;
   *  - đã thích → xóa bản ghi và giảm bộ đếm có điều kiện favorite_count > 0 (CHECK >= 0 là chốt chặn cuối);
   *  - chưa thích → tạo bản ghi (PK user_id + product_id) và tăng bộ đếm. Cộng/trừ là phép UPDATE nguyên tử nên
   *    nhiều người dùng thả tim cùng lúc không làm lệch bộ đếm.
   */
  toggleFavorite(userId: string, productId: string): Promise<FavoriteToggleResult> {
    return this.db.$transaction(async (tx) => {
      await lockCustomer(tx, userId);
      const product = await tx.product.findFirst({
        where: { id: productId, ...PUBLIC_PRODUCT_WHERE },
        select: { id: true },
      });
      if (!product) throw new NotFoundException(NOT_PUBLIC_MESSAGE);

      const removed = await tx.productFavorite.deleteMany({ where: { userId, productId } });
      const isFavorited = removed.count === 0;
      if (isFavorited) {
        await tx.productFavorite.create({ data: { userId, productId } });
        await tx.product.update({
          where: { id: productId },
          data: { favoriteCount: { increment: 1 } },
        });
      } else {
        await tx.product.updateMany({
          where: { id: productId, favoriteCount: { gt: 0 } },
          data: { favoriteCount: { decrement: 1 } },
        });
      }

      const { favoriteCount } = await tx.product.findUniqueOrThrow({
        where: { id: productId },
        select: { favoriteCount: true },
      });
      return { productId, isFavorited, favoriteCount };
    });
  }
}
