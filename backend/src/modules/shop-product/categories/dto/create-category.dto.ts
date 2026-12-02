import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { SLUG_REGEX } from '../../../../common/utils/slug.util';
import { collapseSpaces, trimValue } from '../../../auth-user/auth/auth.constants';

/** POST /categories — Staff/Admin tạo danh mục gốc hoặc danh mục con (tối đa 2 cấp). */
export class CreateCategoryDto {
  @ApiProperty({ example: 'Nhà bếp xanh', maxLength: 150 })
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên danh mục' })
  @MaxLength(150, { message: 'Tên danh mục tối đa 150 ký tự' })
  name: string;

  @ApiPropertyOptional({ example: 'nha-bep-xanh', description: 'Bỏ trống → tự sinh từ tên' })
  @IsOptional()
  @Transform(trimValue)
  @Matches(SLUG_REGEX, { message: 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang' })
  @MaxLength(180)
  slug?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Danh mục cha (phải là danh mục gốc)' })
  @IsOptional()
  @IsUUID('all', { message: 'Danh mục cha không hợp lệ' })
  parentId?: string;
}
