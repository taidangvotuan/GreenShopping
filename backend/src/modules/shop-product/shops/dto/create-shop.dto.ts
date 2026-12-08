import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { collapseSpaces, trimValue } from '../../../auth-user/auth/auth.constants';

export class CreateShopDto {
  @ApiProperty({ example: 'Mộc Living', maxLength: 150 })
  @Transform(collapseSpaces)
  @IsString({ message: 'Tên cửa hàng phải là chuỗi' })
  @IsNotEmpty({ message: 'Vui lòng nhập tên cửa hàng' })
  @MaxLength(150, { message: 'Tên cửa hàng tối đa 150 ký tự' })
  name!: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @Transform(trimValue)
  @ValidateIf((_shop, value: unknown) => value !== undefined)
  @IsString({ message: 'Giới thiệu cửa hàng phải là chuỗi' })
  @MaxLength(2000, { message: 'Giới thiệu cửa hàng tối đa 2.000 ký tự' })
  description?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    example: 'TP Hồ Chí Minh',
    description: 'Tỉnh/thành nơi gửi hàng, dùng ước lượng quãng đường khi tính CO2e của đơn.',
  })
  @Transform(trimValue)
  @ValidateIf((_shop, value: unknown) => value !== undefined)
  @IsString({ message: 'Tỉnh/thành gửi hàng phải là chuỗi' })
  @MaxLength(100, { message: 'Tỉnh/thành gửi hàng tối đa 100 ký tự' })
  province?: string;
}
