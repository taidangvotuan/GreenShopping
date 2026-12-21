import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/utils/pagination.util';
import { MasterOrderStatus, PaymentStatus } from '../../../../generated/prisma/client';
import { trimString } from '../../checkout/dto/checkout.dto';

/** GET /orders — đơn của chính khách, mỗi trang cố định 25 đơn. */
export class BuyerOrderFilterDto extends PickType(PaginationQueryDto, ['page'] as const) {
  @ApiPropertyOptional({ description: 'Mã đơn GS-XXXXXXXX, tên sản phẩm, tên shop hoặc mã vận đơn', maxLength: 100 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;
}

/** UC-21. Khoảng ngày đặt đơn tính theo giờ Việt Nam, bao gồm cả ngày đầu và cuối. */
export class OrderFilterDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Mã GS-XXXXXXXX, UUID hoặc số điện thoại nhận hàng' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  search?: string;

  @ApiPropertyOptional({ description: 'Tên shop tại thời điểm đặt hàng' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(150)
  shop?: string;

  @ApiPropertyOptional({ enum: MasterOrderStatus })
  @IsOptional()
  @IsEnum(MasterOrderStatus, { message: 'Trạng thái đơn hàng không hợp lệ.' })
  status?: MasterOrderStatus;

  @ApiPropertyOptional({ enum: PaymentStatus })
  @IsOptional()
  @IsEnum(PaymentStatus, { message: 'Trạng thái thanh toán không hợp lệ.' })
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional({ format: 'date', description: 'Từ ngày (giờ Việt Nam)' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Ngày bắt đầu phải có dạng YYYY-MM-DD.' })
  @IsISO8601({ strict: true }, { message: 'Ngày bắt đầu không hợp lệ.' })
  from?: string;

  @ApiPropertyOptional({ format: 'date', description: 'Đến hết ngày (giờ Việt Nam)' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Ngày kết thúc phải có dạng YYYY-MM-DD.' })
  @IsISO8601({ strict: true }, { message: 'Ngày kết thúc không hợp lệ.' })
  to?: string;
}
