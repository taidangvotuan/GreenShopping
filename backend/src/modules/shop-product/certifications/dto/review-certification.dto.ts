import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { trimValue } from '../../../auth-user/auth/auth.constants';

const decisions = ['APPROVED', 'REJECTED'] as const;

export class ReviewCertificationDto {
  @ApiProperty({ enum: decisions })
  @IsIn(decisions)
  status!: (typeof decisions)[number];

  @ApiPropertyOptional({ description: 'Bắt buộc khi từ chối', maxLength: 1000 })
  @Transform(trimValue)
  @ValidateIf(
    (dto: ReviewCertificationDto, value: unknown) =>
      dto.status === 'REJECTED' || value !== undefined,
  )
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do từ chối chứng nhận' })
  @MaxLength(1000)
  note?: string;
}
