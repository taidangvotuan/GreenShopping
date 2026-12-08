import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { trimString } from '../../../cart-order/checkout/dto/checkout.dto';
import { VN_PHONE_REGEX } from '../../auth/auth.constants';

/** UC-03: địa chỉ nhận hàng trong sổ địa chỉ của khách (khớp cột bảng address và DeliveryAddressDto). */
export class CreateAddressDto {
  @ApiProperty({ maxLength: 150 })
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  recipientName!: string;

  @ApiProperty({ example: '0901234567' })
  @Transform(trimString)
  @Matches(VN_PHONE_REGEX, { message: 'Số điện thoại nhận hàng không hợp lệ.' })
  phone!: string;

  @ApiProperty({ maxLength: 100, example: 'TP Hồ Chí Minh' })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  province!: string;

  @ApiProperty({ maxLength: 100 })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  ward!: string;

  @ApiProperty({ maxLength: 255 })
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  addressLine!: string;

  @ApiPropertyOptional({ description: 'Đặt làm địa chỉ mặc định khi thanh toán.' })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
