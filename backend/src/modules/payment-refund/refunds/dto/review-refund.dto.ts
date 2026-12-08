import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { trimString } from '../../../cart-order/checkout/dto/checkout.dto';

/** PATCH /refunds/:id/complete — Admin xác nhận đã hoàn tiền (ghi chú mã giao dịch hoàn nếu có). */
export class CompleteRefundDto {
  @ApiPropertyOptional({ maxLength: 255, example: 'Đã hoàn qua VNPAY Sandbox, mã GD 14123456' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(255)
  note?: string;
}
