import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDefined,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaymentMethod, ShippingMethod } from '../../../../generated/prisma/client';
import { VN_PHONE_REGEX } from '../../../auth-user/auth/auth.constants';
import { AddCartItemDto } from '../../cart/dto/add-cart-item.dto';

export const MAX_CART_LINES = 100;
export const MAX_POINTS = 2_147_483_647;
export const MAX_TOTAL = 10 ** 15;

export function trimString({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class ShippingSelectionDto {
  @ApiProperty({ format: 'uuid' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID('4')
  shopId!: string;

  @ApiProperty({
    enum: ShippingMethod,
    description: 'GREEN là giao bằng xe điện mô phỏng.',
  })
  @IsEnum(ShippingMethod)
  method!: ShippingMethod;
}

export class PackagingSelectionDto {
  @ApiProperty({ format: 'uuid' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID('4')
  shopId!: string;

  @ApiProperty({ format: 'uuid', description: 'packaging_option_id (GET /packaging-options).' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID('4')
  packagingOptionId!: string;
}

export class QuoteDto {
  @IsOptional()
  @IsObject()
  @Type(() => AddCartItemDto)
  @ValidateNested()
  buyNow?: AddCartItemDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_CART_LINES)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  cartItemIds?: string[];

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(32)
  voucherCode?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_POINTS)
  points?: number;

  @ApiPropertyOptional({
    type: [ShippingSelectionDto],
    description: 'Chọn phương thức theo cửa hàng. Cửa hàng không được chọn dùng STANDARD.',
    maxItems: MAX_CART_LINES,
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(MAX_CART_LINES)
  @IsObject({ each: true })
  @ArrayUnique((selection: ShippingSelectionDto | null) => selection?.shopId)
  @Type(() => ShippingSelectionDto)
  @ValidateNested({ each: true })
  shippingSelections?: ShippingSelectionDto[];

  @ApiPropertyOptional({
    type: [PackagingSelectionDto],
    description: 'Chọn bao bì theo cửa hàng (Eco-Packaging). Cửa hàng không được chọn dùng bao bì mặc định.',
    maxItems: MAX_CART_LINES,
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(MAX_CART_LINES)
  @IsObject({ each: true })
  @ArrayUnique((selection: PackagingSelectionDto | null) => selection?.shopId)
  @Type(() => PackagingSelectionDto)
  @ValidateNested({ each: true })
  packagingSelections?: PackagingSelectionDto[];

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Tỉnh/thành người nhận, chỉ dùng ước lượng quãng đường khi báo giá CO2e.',
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  province?: string;
}

export class DeliveryAddressDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  recipientName!: string;

  @Transform(trimString)
  @Matches(VN_PHONE_REGEX, { message: 'Số điện thoại nhận hàng không hợp lệ.' })
  phone!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  province!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  ward!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  addressLine!: string;
}

export class CheckoutDto extends QuoteDto {
  @IsUUID('4')
  requestId!: string;

  @IsDefined()
  @IsObject()
  @Type(() => DeliveryAddressDto)
  @ValidateNested()
  address!: DeliveryAddressDto;

  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @IsInt()
  @Min(0)
  @Max(MAX_TOTAL)
  expectedTotal!: number;
}
