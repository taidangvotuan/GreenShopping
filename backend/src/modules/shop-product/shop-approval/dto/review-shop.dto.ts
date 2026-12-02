import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/utils/pagination.util';
import type { ShopStatus } from '../../../../generated/prisma/client';
import { trimText } from '../../shop-product.shared';

export const SHOP_STATUSES = ['PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED'] as const satisfies readonly ShopStatus[];

/** POST /shop-approvals/:shopId/reject — lý do bắt buộc, Seller nhìn thấy để sửa hồ sơ. */
export class RejectShopDto {
  @ApiProperty({ example: 'Logo và mô tả chưa thể hiện sản phẩm xanh, vui lòng bổ sung.' })
  @Transform(trimText)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do từ chối' })
  @MinLength(5, { message: 'Lý do từ chối tối thiểu 5 ký tự' })
  @MaxLength(1000)
  reason: string;
}

export class ShopApprovalFilterDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SHOP_STATUSES, default: 'PENDING' })
  @IsOptional()
  @IsIn(SHOP_STATUSES, { message: `status chỉ nhận ${SHOP_STATUSES.join(', ')}` })
  status?: ShopStatus;
}
