import { ApiProperty } from '@nestjs/swagger';

/** Thông tin user trả về client — KHÔNG bao giờ chứa password_hash. */
export class AuthUserDto {
  @ApiProperty({ format: 'uuid' }) userId: string;
  @ApiProperty() fullName: string;
  @ApiProperty() email: string;
  @ApiProperty({ nullable: true, type: String }) phone: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date',
    example: '2000-01-31',
    description: 'GS-14: ngày sinh khai lúc đăng ký, chỉ trả cho chính chủ; tài khoản không có ngày sinh → null.',
  })
  dateOfBirth: string | null;
  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE', 'LOCKED', 'PENDING'] }) status: string;
  @ApiProperty({ type: [String], example: ['CUSTOMER'] }) roles: string[];
  @ApiProperty({ type: [String], example: ['product:read'] }) permissions: string[];
  @ApiProperty() createdAt: Date;
}

/** Đăng ký đang chờ nhập mã xác thực email. */
export class PendingRegistrationDto {
  @ApiProperty({ format: 'uuid', description: 'Gửi kèm khi xác thực hoặc gửi lại mã' }) registrationId: string;
  @ApiProperty() email: string;
  @ApiProperty({ example: 600, description: 'Mã còn hiệu lực (giây)' }) expiresInSeconds: number;
  @ApiProperty({ example: 60, description: 'Chờ bao lâu mới được gửi lại mã (giây)' }) resendAfterSeconds: number;
}

export class LoginResponseDto {
  @ApiProperty() access_token: string;
  @ApiProperty({ example: 'Bearer' }) token_type: string;
  @ApiProperty({ example: '30m' }) expires_in: string;
  @ApiProperty({ type: AuthUserDto }) user: AuthUserDto;
}

export class LogoutResponseDto {
  @ApiProperty({ example: true }) loggedOut: boolean;
}
