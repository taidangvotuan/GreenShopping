import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { trimValue } from '../../../auth-user/auth/auth.constants';

export const PRODUCT_SORTS = ['newest', 'favorite_desc', 'price_asc', 'price_desc'] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const DEFAULT_PAGE_SIZE = 12;
export const MAX_PAGE_SIZE = 48;
const MAX_PAGE = 10_000;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Query string chỉ có chuỗi: nhận đúng "true"/"false", giá trị khác giữ nguyên để @IsBoolean báo 400. */
function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return value;
}

/**
 * Bộ lọc GET /products (UC-04, FR-03, NFR-04). Tham số lạ bị ValidationPipe (forbidNonWhitelisted) từ chối 400.
 * Mọi điều kiện kết hợp AND; luôn kèm Product.status = ACTIVE và Shop.status = ACTIVE ở tầng service.
 */
export class ProductFilterDto {
  @ApiPropertyOptional({ description: 'Tìm theo tên sản phẩm hoặc tên cửa hàng', maxLength: 100 })
  @IsOptional()
  @Transform(trimValue)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Danh mục (gồm cả danh mục con)' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Slug danh mục, vd. nha-bep-xanh (gồm cả danh mục con)' })
  @IsOptional()
  @Matches(SLUG_REGEX, { message: 'categorySlug không hợp lệ' })
  @MaxLength(180)
  categorySlug?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  shopId?: string;

  @ApiPropertyOptional({ description: 'Slug cửa hàng, vd. moc-living' })
  @IsOptional()
  @Matches(SLUG_REGEX, { message: 'shopSlug không hợp lệ' })
  @MaxLength(220)
  shopSlug?: string;

  @ApiPropertyOptional({
    description: 'true: chỉ sản phẩm có ít nhất một chứng nhận APPROVED còn hạn (expires_at > hiện tại)',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean({ message: 'hasGreenCert chỉ nhận true hoặc false' })
  hasGreenCert?: boolean;

  @ApiPropertyOptional({ enum: PRODUCT_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(PRODUCT_SORTS, { message: `sortBy chỉ nhận ${PRODUCT_SORTS.join(', ')}` })
  sortBy?: ProductSort;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: MAX_PAGE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  page?: number;

  @ApiPropertyOptional({ default: DEFAULT_PAGE_SIZE, minimum: 1, maximum: MAX_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number;
}
