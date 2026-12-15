import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { LateVnpayResolution, PaymentStatus } from '../../../../generated/prisma/client';
import { trimString } from '../../../cart-order/checkout/dto/checkout.dto';

const resultDescription =
  'REFUNDED: đã hoàn tiền cho khách tại cổng VNPAY. NOT_CHARGED: đối chiếu tại VNPAY thấy khách không bị trừ tiền ' +
  '(giao dịch đã đảo).';

/** GS-06: Admin ghi nhận đã xử lý ca VNPAY báo thành công sau khi đơn hết hạn / bị hủy. */
export class ResolveLateVnpayDto {
  @ApiProperty({ enum: LateVnpayResolution, description: resultDescription })
  @IsEnum(LateVnpayResolution, { message: 'Kết quả xử lý không hợp lệ.' })
  result!: LateVnpayResolution;

  @ApiProperty({ maxLength: 255, example: 'Đã hoàn tiền tại cổng VNPAY, mã hoàn tiền HT-001' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng ghi chú cách đã xử lý (vd. mã hoàn tiền tại VNPAY).' })
  @MaxLength(255)
  note!: string;
}

export class LateVnpayResolverDto {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
}

@ApiSchema({
  description:
    'Giao dịch trong màn quản lý thanh toán. Endpoint thanh toán chưa có DTO response đầy đủ: chỉ mô tả các ' +
    'trường GS-06, các trường khác giữ nguyên.',
})
export class LateVnpayPaymentResponseDto {
  @ApiProperty({ enum: PaymentStatus }) status!: PaymentStatus;
  @ApiProperty({ type: String, nullable: true }) vnpayTransactionNo!: string | null;
  @ApiProperty({
    enum: LateVnpayResolution,
    nullable: true,
    description:
      'GS-06: kết quả Admin ghi nhận cho ca VNPAY xác nhận muộn; null khi chưa xử lý hoặc không phải ca muộn. ' +
      resultDescription,
  })
  lateResolution!: LateVnpayResolution | null;
  @ApiProperty({ type: String, nullable: true }) lateResolutionNote!: string | null;
  @ApiProperty({ type: Date, nullable: true }) lateResolvedAt!: Date | null;
  @ApiProperty({ type: LateVnpayResolverDto, nullable: true }) lateResolvedBy!: LateVnpayResolverDto | null;
}

@ApiSchema({ description: 'Trang giao dịch (GET /payments/manage): chỉ mô tả các trường GS-06 của items[].' })
export class LateVnpayPaymentPageResponseDto {
  @ApiProperty({ type: [LateVnpayPaymentResponseDto] }) items!: LateVnpayPaymentResponseDto[];
}
