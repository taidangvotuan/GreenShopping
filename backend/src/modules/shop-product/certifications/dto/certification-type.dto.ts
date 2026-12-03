import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { collapseSpaces, trimValue } from '../../../auth-user/auth/auth.constants';
import { trimText } from '../../shop-product.shared';

/** POST /certifications — Staff/Admin thêm loại chứng nhận (UC-20). */
export class CreateCertificationTypeDto {
  @ApiProperty({ example: 'FSC – Hội đồng Quản lý Rừng', maxLength: 150 })
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên chứng nhận' })
  @MaxLength(150)
  name: string;

  @ApiProperty({ example: 'Forest Stewardship Council', maxLength: 200 })
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tổ chức cấp' })
  @MaxLength(200)
  issuer: string;

  @ApiPropertyOptional({ example: 'FSC', description: 'Mã tiêu chuẩn hiển thị trên nhãn xanh' })
  @IsOptional()
  @Transform(trimValue)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, {
    message: 'Mã tiêu chuẩn chỉ gồm chữ, số, dấu chấm, gạch ngang, gạch dưới',
  })
  @MaxLength(100)
  standardCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimText)
  @IsString()
  @MaxLength(2000)
  description?: string;
}

/** PATCH /certifications/:id — sửa thông tin hoặc ngưng/khôi phục sử dụng (isActive). */
export class UpdateCertificationTypeDto extends PartialType(CreateCertificationTypeDto) {
  @ApiPropertyOptional({ description: 'false → ngưng sử dụng (Seller không khai báo mới được)' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
