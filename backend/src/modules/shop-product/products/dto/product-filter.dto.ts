import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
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
/** Số slug tối đa mỗi bộ lọc chọn nhiều (danh mục / cửa hàng). */
export const MAX_SLUGS_PER_FILTER = 50;

/** Query string chỉ có chuỗi: nhận đúng "true"/"false", giá trị khác giữ nguyên để @IsBoolean báo 400. */
function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return value;
}

/**
 * Bộ lọc chọn nhiều: "a,b" (hoặc lặp tham số ?x=a&x=b) → ["a","b"], bỏ trùng.
 * Phần tử rỗng ("a,,b", "") được giữ lại để @Matches báo 400 thay vì lặng lẽ bỏ qua.
 */
function toSlugList({ value }: { value: unknown }): unknown {
  const parts = Array.isArray(value) ? value : [value];
  if (!parts.every((part) => typeof part === 'string')) return value;
  return [...new Set((parts as string[]).flatMap((part) => part.split(',').map((slug) => slug.trim())))];
}

/**
 * Bộ lọc GET /products (UC-04, FR-03, NFR-04). Tham số lạ bị ValidationPipe (forbidNonWhitelisted) từ chối 400.
 * Các điều kiện khác nhau kết hợp AND; nhiều slug trong cùng một bộ lọc kết hợp OR; luôn kèm Product.status = ACTIVE và Shop.status = ACTIVE ở tầng service.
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

  @ApiPropertyOptional({
    type: String,
    description: 'Một hoặc nhiều slug danh mục ngăn cách bằng dấu phẩy (OR), vd. nha-bep-xanh,do-gia-dung; gồm cả danh mục con',
  })
  @IsOptional()
  @Transform(toSlugList)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_SLUGS_PER_FILTER)
  @Matches(SLUG_REGEX, { each: true, message: 'categorySlug không hợp lệ' })
  @MaxLength(180, { each: true })
  categorySlug?: string[];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  shopId?: string;

  @ApiPropertyOptional({
    type: String,
    description: 'Một hoặc nhiều slug cửa hàng ngăn cách bằng dấu phẩy (OR), vd. moc-living,tre-viet',
  })
  @IsOptional()
  @Transform(toSlugList)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_SLUGS_PER_FILTER)
  @Matches(SLUG_REGEX, { each: true, message: 'shopSlug không hợp lệ' })
  @MaxLength(220, { each: true })
  shopSlug?: string[];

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
