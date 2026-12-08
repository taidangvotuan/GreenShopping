import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength, MinLength, ValidateBy } from 'class-validator';
import { PASSWORD_REGEX } from '../../auth/auth.constants';

/** PATCH /users/me/password — UC-03 đổi mật khẩu (cùng chính sách mật khẩu với đăng ký). */
export class ChangePasswordDto {
  @ApiProperty()
  @IsString({ message: 'Mật khẩu hiện tại phải là chuỗi' })
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu hiện tại' })
  @MaxLength(128)
  currentPassword: string;

  @ApiProperty({ example: 'GreenShop@2027', minLength: 8 })
  @IsString({ message: 'Mật khẩu mới phải là chuỗi' })
  @MinLength(8, { message: 'Mật khẩu tối thiểu 8 ký tự' })
  @MaxLength(128, { message: 'Mật khẩu tối đa 128 ký tự' })
  @Matches(PASSWORD_REGEX, {
    message:
      'Mật khẩu phải có chữ hoa, chữ thường, chữ số, ký tự đặc biệt (!@#$%^&*) và không chứa khoảng trắng',
  })
  newPassword: string;

  @ApiProperty({ description: 'Phải trùng khớp chính xác với newPassword' })
  @IsString({ message: 'Mật khẩu xác nhận phải là chuỗi' })
  @IsNotEmpty({ message: 'Vui lòng nhập lại mật khẩu mới' })
  @ValidateBy(
    {
      name: 'matchesNewPassword',
      validator: {
        validate: (value, args) =>
          value === (args?.object as { newPassword?: unknown } | undefined)?.newPassword,
      },
    },
    { message: 'Mật khẩu xác nhận không khớp' },
  )
  confirmPassword: string;
}
