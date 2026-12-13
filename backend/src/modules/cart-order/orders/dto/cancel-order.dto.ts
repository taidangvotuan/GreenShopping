import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { trimString } from '../../checkout/dto/checkout.dto';

/** UC-07: lý do khách hủy đơn con hoặc toàn bộ đơn hàng. */
export class CancelOrderDto {
  @ApiProperty({ maxLength: 500, example: 'Đặt nhầm số lượng' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng cho biết lý do hủy.' })
  @MaxLength(500)
  reason!: string;
}
