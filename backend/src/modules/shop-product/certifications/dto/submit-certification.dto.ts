import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { trimValue } from '../../../auth-user/auth/auth.constants';

const dateOnly = /^[1-9]\d{3}-\d{2}-\d{2}$/;

export class SubmitCertificationDto {
  @IsUUID()
  certificationId!: string;

  @Transform(trimValue)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  certificateNumber!: string;

  @Matches(dateOnly, { message: 'Ngày cấp phải có định dạng YYYY-MM-DD' })
  @IsDateString({ strict: true })
  issuedAt!: string;

  @Matches(dateOnly, { message: 'Ngày hết hạn phải có định dạng YYYY-MM-DD' })
  @IsDateString({ strict: true })
  expiresAt!: string;

  @Transform(trimValue)
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  documentUrl?: string;
}
