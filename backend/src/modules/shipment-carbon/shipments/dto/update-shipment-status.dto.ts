import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { SubOrderStatus } from '../../../../generated/prisma/client';
import { trimString } from '../../../cart-order/checkout/dto/checkout.dto';

export class UpdateShipmentStatusDto {
  @IsEnum(SubOrderStatus)
  expectedStatus!: SubOrderStatus;

  @IsEnum(SubOrderStatus)
  status!: SubOrderStatus;

  // Nguồn của mốc giao hàng do server suy ra từ vai trò và cờ này, client không tự chọn được.
  @ApiPropertyOptional({
    description: 'Cập nhật ngoại lệ (MANUAL) của ADMIN/STAFF, bắt buộc kèm lý do trong note.',
  })
  @IsOptional()
  @IsBoolean()
  override?: boolean;

  @ApiPropertyOptional({ description: 'Lý do bắt buộc khi hủy đơn con hoặc cập nhật ngoại lệ.' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class FallbackToSimulationDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng ghi lý do chuyển sang giao mô phỏng.' })
  @MaxLength(300)
  note!: string;
}
