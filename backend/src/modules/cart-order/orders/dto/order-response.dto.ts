import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { PaymentMethod, PaymentStatus } from '../../../../generated/prisma/client';

/** Phần `payment` trong danh sách và chi tiết đơn tổng, phía khách lẫn quản trị. */
export class OrderPaymentSummaryDto {
  @ApiProperty({ enum: PaymentMethod }) method!: PaymentMethod;
  @ApiProperty({ enum: PaymentStatus }) status!: PaymentStatus;
  @ApiProperty({
    type: String,
    example: '100000',
    description:
      'GS-02: số tiền hiện hành của giao dịch. COD: số còn phải thu, đã trừ các đơn con bị hủy (hủy hết → 0); ' +
      'tổng ban đầu vẫn là grandTotal của đơn. Online: số tiền đã thanh toán, phần hoàn của đơn con hủy xem refund.',
  })
  amount!: string;
  @ApiProperty({ type: Date, nullable: true }) expiresAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) resolvedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) codReconciledAt!: Date | null;
}

@ApiSchema({
  description: 'Đơn tổng. Endpoint đơn hàng chưa có DTO response đầy đủ: chỉ mô tả trường payment, các trường khác giữ nguyên.',
})
export class OrderPaymentResponseDto {
  @ApiProperty({ type: OrderPaymentSummaryDto }) payment!: OrderPaymentSummaryDto;
}

@ApiSchema({
  description: 'Trang đơn tổng (GET /orders, GET /orders/manage): chỉ mô tả items[].payment, các trường khác giữ nguyên.',
})
export class OrderPagePaymentResponseDto {
  @ApiProperty({ type: [OrderPaymentResponseDto] }) items!: OrderPaymentResponseDto[];
}
