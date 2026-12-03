import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { SLUG_REGEX } from '../../../../common/utils/slug.util';
import type { CategoryStatus } from '../../../../generated/prisma/client';
import { collapseSpaces, trimValue } from '../../../auth-user/auth/auth.constants';

export const CATEGORY_STATUSES = ['ACTIVE', 'INACTIVE'] as const satisfies readonly CategoryStatus[];

/** PATCH /categories/:id — đổi tên/slug, chuyển cấp (parentId null = thành danh mục gốc), ẩn/hiện. */
export class UpdateCategoryDto {
  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên danh mục' })
  @MaxLength(150, { message: 'Tên danh mục tối đa 150 ký tự' })
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimValue)
  @Matches(SLUG_REGEX, { message: 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang' })
  @MaxLength(180)
  slug?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'null → chuyển thành danh mục gốc' })
  @IsOptional()
  @IsUUID('all', { message: 'Danh mục cha không hợp lệ' })
  parentId?: string | null;

  @ApiPropertyOptional({ enum: CATEGORY_STATUSES })
  @IsOptional()
  @IsIn(CATEGORY_STATUSES, { message: 'Trạng thái chỉ nhận ACTIVE hoặc INACTIVE' })
  status?: CategoryStatus;
}
