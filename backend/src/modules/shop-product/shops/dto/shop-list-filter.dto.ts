import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/utils/pagination.util';
import { trimValue } from '../../../auth-user/auth/auth.constants';

/** GET /shops — danh bạ cửa hàng công khai. */
export class ShopListFilterDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Tìm theo tên hoặc phần giới thiệu cửa hàng', maxLength: 100 })
  @IsOptional()
  @Transform(trimValue)
  @IsString()
  @MaxLength(100)
  search?: string;
}
