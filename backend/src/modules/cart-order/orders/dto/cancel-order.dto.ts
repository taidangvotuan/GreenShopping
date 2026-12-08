import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { trimString } from '../../checkout/dto/checkout.dto';

/** POST /orders/:id/sub-orders/:subOrderId/cancel — UC-07 khách hủy đơn con khi còn PROCESSING. */
export class CancelSubOrderDto {
  @ApiProperty({ maxLength: 500, example: 'Đặt nhầm số lượng' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng cho biết lý do hủy.' })
  @MaxLength(500)
  reason!: string;
}
