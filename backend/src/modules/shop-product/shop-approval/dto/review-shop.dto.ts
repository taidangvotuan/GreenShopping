import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { trimValue } from '../../../auth-user/auth/auth.constants';

const reviewStatuses = ['ACTIVE', 'REJECTED'] as const;

export class ReviewShopDto {
  @ApiProperty({ enum: reviewStatuses })
  @IsIn(reviewStatuses, { message: 'Chọn duyệt hoặc từ chối cửa hàng' })
  status!: (typeof reviewStatuses)[number];

  @ApiPropertyOptional({ description: 'Bắt buộc khi từ chối', maxLength: 1000 })
  @Transform(trimValue)
  @ValidateIf((review: ReviewShopDto, value: unknown) => review.status === 'REJECTED' || value !== undefined)
  @IsString({ message: 'Lý do phải là chuỗi' })
  @IsNotEmpty({ message: 'Vui lòng nhập lý do từ chối' })
  @MaxLength(1000, { message: 'Lý do tối đa 1.000 ký tự' })
  note?: string;
}
