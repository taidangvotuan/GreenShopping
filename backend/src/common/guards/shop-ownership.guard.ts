import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthenticatedRequest } from '../interfaces/authenticated-request.interface';

/** Phạm vi shop đã kiểm tra, gắn vào request để service dùng lại (không truy vấn lần hai). */
export interface ShopScope {
  shopId: string;
  ownerId: string;
  /** ADMIN được thao tác hỗ trợ trên mọi shop. */
  isAdmin: boolean;
}

export interface ShopScopedRequest extends AuthenticatedRequest {
  shopScope?: ShopScope;
}

export const SHOP_FORBIDDEN_MESSAGE = 'Bạn không có quyền quản lý shop này';

/**
 * FR-11 / UC-11 / UC-15: Seller chỉ thao tác dữ liệu thuộc shop mình sở hữu.
 * Đọc `:shopId` (ưu tiên) hoặc `:productId` từ route → tìm shop → so `owner_user_id` với người gọi.
 *  - Không tìm thấy → 404; không phải chủ (và không phải ADMIN) → 403.
 *  - Chạy SAU JwtAuthGuard + RolesGuard toàn cục (guard gắn bằng @UseGuards chạy sau guard APP_GUARD).
 * Service vẫn lọc theo chủ shop (phòng thủ nhiều lớp) — guard không phải lớp kiểm tra duy nhất.
 */
@Injectable()
export class ShopOwnershipGuard implements CanActivate {
  constructor(private readonly db: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ShopScopedRequest>();
    const user = request.user;
    if (!user) throw new UnauthorizedException('Phiên đăng nhập không hợp lệ hoặc đã hết hạn');

    const { shopId, productId } = (request.params ?? {}) as Record<string, string | undefined>;
    const shop = shopId
      ? await this.findShop(shopId)
      : productId
        ? await this.findProductShop(productId)
        : null;
    if (!shopId && !productId) {
      throw new InternalServerErrorException('ShopOwnershipGuard cần tham số :shopId hoặc :productId');
    }
    if (!shop) throw new NotFoundException(shopId ? 'Không tìm thấy shop' : 'Không tìm thấy sản phẩm');

    const isAdmin = user.roles.includes('ADMIN');
    if (!isAdmin && shop.ownerId !== user.userId) throw new ForbiddenException(SHOP_FORBIDDEN_MESSAGE);

    request.shopScope = { shopId: shop.id, ownerId: shop.ownerId, isAdmin };
    return true;
  }

  private async findShop(shopId: string) {
    if (!isUUID(shopId)) throw new BadRequestException('Mã shop không hợp lệ');
    return this.db.shop.findUnique({ where: { id: shopId }, select: { id: true, ownerId: true } });
  }

  private async findProductShop(productId: string) {
    if (!isUUID(productId)) throw new BadRequestException('Mã sản phẩm không hợp lệ');
    const product = await this.db.product.findUnique({
      where: { id: productId },
      select: { shop: { select: { id: true, ownerId: true } } },
    });
    return product?.shop ?? null;
  }
}
