import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/utils/pagination.util';
import { SubOrderStatus } from '../../../../generated/prisma/client';
import { trimString } from '../../../cart-order/checkout/dto/checkout.dto';

/** GET /shipments — mỗi trang cố định 25 đơn con. */
export class ShipmentFilterDto extends PickType(PaginationQueryDto, ['page'] as const) {
  @ApiPropertyOptional({ enum: SubOrderStatus })
  @IsOptional()
  @IsEnum(SubOrderStatus, { message: 'Trạng thái giao hàng không hợp lệ.' })
  status?: SubOrderStatus;

  @ApiPropertyOptional({
    description: 'Mã đơn GS-XXXXXXXX, mã vận đơn, tên hoặc số điện thoại người nhận, tên sản phẩm, tên shop',
    maxLength: 100,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;
}
