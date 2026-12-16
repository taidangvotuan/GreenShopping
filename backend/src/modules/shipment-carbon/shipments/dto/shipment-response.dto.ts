import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { ShipmentDispatchStatus, ShipmentProvider } from '../../../../generated/prisma/client';

/** Phần `shipment` của đơn con trong màn vận chuyển (người bán, Admin/Staff). */
export class ShipmentTrackingDto {
  @ApiProperty({ type: String, nullable: true }) trackingCode!: string | null;
  @ApiProperty({ enum: ShipmentProvider }) provider!: ShipmentProvider;
  @ApiProperty({ enum: ShipmentDispatchStatus }) dispatchStatus!: ShipmentDispatchStatus;
  @ApiProperty({ type: Date, nullable: true }) dispatchStartedAt!: Date | null;
  @ApiProperty({
    type: Date,
    nullable: true,
    description:
      'GS-07: mốc tiến độ mới nhất của hãng (Ahamove), kể cả tin không đổi trạng thái nội bộ như ACCEPTED khi ' +
      'đang READY; tin trùng hoặc cũ không dời mốc. Nút chuyển giao mô phỏng chỉ mở khi mốc này và nhật ký ' +
      'cùng cũ hơn 1 giờ.',
  })
  providerStatusAt!: Date | null;
  @ApiProperty({ type: Date }) createdAt!: Date;
}

@ApiSchema({
  description:
    'Đơn con trong màn vận chuyển. Endpoint vận chuyển chưa có DTO response đầy đủ: chỉ mô tả trường shipment, ' +
    'các trường khác giữ nguyên.',
})
export class ShipmentProgressResponseDto {
  @ApiProperty({ type: ShipmentTrackingDto, nullable: true }) shipment!: ShipmentTrackingDto | null;
}

@ApiSchema({
  description: 'Trang đơn con (GET /shipments): chỉ mô tả items[].shipment, các trường khác giữ nguyên.',
})
export class ShipmentPageResponseDto {
  @ApiProperty({ type: [ShipmentProgressResponseDto] }) items!: ShipmentProgressResponseDto[];
}
