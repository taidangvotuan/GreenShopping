import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { trimValue, USER_STATUS } from '../../auth/auth.constants';

const MANAGED_STATUSES = [USER_STATUS.ACTIVE, USER_STATUS.LOCKED] as const;
const MAX_REASON_LENGTH = 500;

type ManagedUserStatus = (typeof MANAGED_STATUSES)[number];

export class UpdateUserStatusDto {
  @ApiProperty({ enum: MANAGED_STATUSES })
  @IsIn(MANAGED_STATUSES, { message: 'Trạng thái phải là ACTIVE hoặc LOCKED' })
  status: ManagedUserStatus;

  @ApiProperty({ maxLength: MAX_REASON_LENGTH })
  @Transform(trimValue)
  @IsString({ message: 'Lý do phải là chuỗi' })
  @IsNotEmpty({ message: 'Vui lòng nhập lý do' })
  @MaxLength(MAX_REASON_LENGTH, { message: 'Lý do tối đa 500 ký tự' })
  reason: string;
}
