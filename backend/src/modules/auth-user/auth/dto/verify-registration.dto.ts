import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsUUID, Matches } from 'class-validator';
import { trimValue } from '../auth.constants';
import { VERIFICATION_CODE_REGEX } from '../registration-code';

export class ResendRegistrationCodeDto {
  @ApiProperty({ format: 'uuid', description: 'registrationId nhận từ POST /auth/register' })
  @IsUUID(undefined, { message: 'Mã phiên đăng ký không hợp lệ' })
  registrationId: string;
}

export class VerifyRegistrationDto extends ResendRegistrationCodeDto {
  @ApiProperty({ example: '042917', description: 'Mã 6 chữ số gửi tới email đăng ký' })
  @Transform(trimValue)
  @Matches(VERIFICATION_CODE_REGEX, { message: 'Mã xác thực gồm 6 chữ số' })
  code: string;
}
