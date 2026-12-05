import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { collapseSpaces } from '../../../auth-user/auth/auth.constants';
import { trimText, URL_OR_PATH_MESSAGE, URL_OR_PATH_REGEX } from '../../shop-product.shared';

export const MAX_PRICE = 1_000_000_000;
export const MAX_STOCK = 1_000_000;
export const MAX_WEIGHT_GRAMS = 1_000_000;
export const MAX_IMAGES = 8;

const trimEach = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((item) => (typeof item === 'string' ? item.trim() : item)) : value;

/**
 * POST /seller/shops/:shopId/products — Seller tạo sản phẩm (DRAFT) thuộc shop ACTIVE của mình (UC-11, FR-12).
 * Ảnh là danh sách URL theo thứ tự hiển thị → product_image.sort_order = vị trí trong mảng (ảnh đầu là ảnh chính).
 */
export class CreateProductDto {
  @ApiProperty({ example: 'Bình nước thủy tinh tái chế 500ml', maxLength: 150 })
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên sản phẩm' })
  @MinLength(2, { message: 'Tên sản phẩm tối thiểu 2 ký tự' })
  @MaxLength(150, { message: 'Tên sản phẩm tối đa 150 ký tự' })
  name: string;

  @ApiProperty({ maxLength: 5000 })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mô tả sản phẩm' })
  @MaxLength(5000, { message: 'Mô tả tối đa 5000 ký tự' })
  description: string;

  @ApiProperty({ example: 189000, description: 'Giá bán (VND, số nguyên)' })
  @Type(() => Number)
  @IsInt({ message: 'Giá bán là số nguyên (VND)' })
  @Min(0, { message: 'Giá bán không được âm' })
  @Max(MAX_PRICE, { message: 'Giá bán tối đa 1.000.000.000 ₫' })
  price: number;

  @ApiProperty({ example: 50 })
  @Type(() => Number)
  @IsInt({ message: 'Tồn kho là số nguyên' })
  @Min(0, { message: 'Tồn kho không được âm' })
  @Max(MAX_STOCK)
  stock: number;

  @ApiPropertyOptional({
    type: Number,
    example: 450,
    minimum: 1,
    maximum: MAX_WEIGHT_GRAMS,
    nullable: true,
  })
  @IsOptional()
  @IsInt({ message: 'Khối lượng vận chuyển phải là số nguyên (g)' })
  @Min(1, { message: 'Khối lượng vận chuyển tối thiểu 1 g' })
  @Max(MAX_WEIGHT_GRAMS, { message: 'Khối lượng vận chuyển tối đa 1.000.000 g' })
  weightGrams?: number | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('all', { message: 'Danh mục không hợp lệ' })
  categoryId?: string | null;

  @ApiProperty({ type: [String], example: ['/shopping/bottle.png'], description: 'Ảnh đầu tiên là ảnh chính' })
  @Transform(trimEach)
  @IsArray()
  @ArrayMinSize(1, { message: 'Cần ít nhất 1 ảnh sản phẩm' })
  @ArrayMaxSize(MAX_IMAGES, { message: `Tối đa ${MAX_IMAGES} ảnh` })
  @ArrayUnique({ message: 'Ảnh sản phẩm bị trùng' })
  @Matches(URL_OR_PATH_REGEX, { each: true, message: URL_OR_PATH_MESSAGE })
  @MaxLength(500, { each: true, message: 'Đường dẫn ảnh tối đa 500 ký tự' })
  images: string[];
}
