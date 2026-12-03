import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { collapseSpaces } from '../../auth/auth.constants';

export class UpdateProfileDto {
  @ApiProperty({ example: 'Nguyễn Văn An', maxLength: 150 })
  @Transform(collapseSpaces)
  @IsString({ message: 'Họ tên phải là chuỗi' })
  @IsNotEmpty({ message: 'Họ tên không được để trống' })
  @MaxLength(150, { message: 'Họ tên tối đa 150 ký tự' })
  fullName!: string;
}
