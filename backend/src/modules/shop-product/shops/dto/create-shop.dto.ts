import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { SLUG_REGEX } from '../../../../common/utils/slug.util';
import { collapseSpaces, trimValue } from '../../../auth-user/auth/auth.constants';
import { trimText, URL_OR_PATH_MESSAGE, URL_OR_PATH_REGEX } from '../../shop-product.shared';

export const BRAND_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
export const MAX_SHIPPING_FEE = 1_000_000;

/** POST /shops — đăng ký mở shop (trạng thái PENDING chờ Staff duyệt). */
export class CreateShopDto {
  @ApiProperty({ example: 'Mộc Living', maxLength: 150 })
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên shop' })
  @MinLength(2, { message: 'Tên shop tối thiểu 2 ký tự' })
  @MaxLength(150, { message: 'Tên shop tối đa 150 ký tự' })
  name: string;

  @ApiPropertyOptional({ example: 'moc-living', description: 'Bỏ trống → tự sinh từ tên shop' })
  @IsOptional()
  @Transform(trimValue)
  @Matches(SLUG_REGEX, { message: 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang' })
  @MaxLength(220)
  slug?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(trimText)
  @IsString()
  @MaxLength(2000, { message: 'Mô tả tối đa 2000 ký tự' })
  description?: string;

  @ApiPropertyOptional({ example: 'https://example.com/logo.png' })
  @IsOptional()
  @Transform(trimValue)
  @Matches(URL_OR_PATH_REGEX, { message: URL_OR_PATH_MESSAGE })
  @MaxLength(500)
  logoUrl?: string;

  @ApiPropertyOptional({ example: '#2E7D32', description: 'Màu thương hiệu dạng #RRGGBB' })
  @IsOptional()
  @Transform(trimValue)
  @Matches(BRAND_COLOR_REGEX, { message: 'Màu thương hiệu phải có dạng #RRGGBB' })
  brandColor?: string;

  @ApiPropertyOptional({ example: 30000, minimum: 0, maximum: MAX_SHIPPING_FEE })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Phí giao hàng là số nguyên (VND)' })
  @Min(0)
  @Max(MAX_SHIPPING_FEE)
  shippingFee?: number;
}
