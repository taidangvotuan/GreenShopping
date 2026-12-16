import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/utils/pagination.util';
import type { ProductStatus } from '../../../../generated/prisma/client';
import { trimValue } from '../../../auth-user/auth/auth.constants';
import { CreateProductDto, MAX_STOCK } from './create-product.dto';

export const PRODUCT_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'ACTIVE',
  'HIDDEN',
  'SUSPENDED',
] as const satisfies readonly ProductStatus[];

/**
 * PATCH /seller/products/:productId — mọi trường đều không bắt buộc; `images` (nếu gửi) THAY THẾ toàn bộ ảnh.
 * categoryId = null → bỏ phân loại. Không có trường status: trạng thái đổi qua visibility/submit/kiểm duyệt.
 * GS-01: form chỉ gửi trường đã sửa; khi sửa `stock` thì gửi kèm `expectedStock` để không ghi đè lượt bán mới.
 */
export class UpdateProductDto extends PartialType(CreateProductDto) {
  @ApiPropertyOptional({
    example: 50,
    description:
      'Số tồn kho lúc mở form, gửi kèm stock. Khác tồn hiện tại → 409, không lưu trường nào. ' +
      'Không gửi thì stock ghi đè như trước (tương thích client cũ).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'expectedStock là số nguyên' })
  @Min(0)
  @Max(MAX_STOCK)
  expectedStock?: number;
}

/** PATCH /seller/products/:productId/visibility — ACTIVE ⇄ HIDDEN (FR-12). */
export class ProductVisibilityDto {
  @ApiProperty({ description: 'true → ACTIVE (đang bán), false → HIDDEN (ẩn)' })
  @IsBoolean({ message: 'visible chỉ nhận true hoặc false' })
  visible: boolean;
}

/** GET /seller/shops/:shopId/products và GET /green-moderation/products */
export class ManagedProductFilterDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PRODUCT_STATUSES })
  @IsOptional()
  @IsIn(PRODUCT_STATUSES, { message: `status chỉ nhận ${PRODUCT_STATUSES.join(', ')}` })
  status?: ProductStatus;

  @ApiPropertyOptional({ description: 'Tìm theo tên sản phẩm hoặc tên shop', maxLength: 100 })
  @IsOptional()
  @Transform(trimValue)
  @IsString()
  @MaxLength(100)
  search?: string;
}
