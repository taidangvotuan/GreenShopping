import { ApiPropertyOptional, ApiProperty, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { ManagedProductFilterDto } from '../../products/dto/update-product.dto';
import { trimText } from '../../shop-product.shared';

/** POST /green-moderation/products/:productId/suspend — Staff tạm gỡ, lý do bắt buộc (UC-22, FR-24). */
export class SuspendProductDto {
  @ApiProperty({ example: 'Ảnh sản phẩm dùng nhãn FSC chưa được duyệt.' })
  @Transform(trimText)
  @IsString({ message: 'Vui lòng nhập lý do tạm gỡ' })
  @IsNotEmpty({ message: 'Vui lòng nhập lý do tạm gỡ' })
  @MinLength(5, { message: 'Lý do tạm gỡ tối thiểu 5 ký tự' })
  @MaxLength(1000)
  reason: string;
}

/** POST /green-moderation/products/:productId/restore — Admin khôi phục, ghi chú tùy chọn. */
export class RestoreProductDto {
  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trimText)
  @IsString()
  @MaxLength(1000)
  note?: string;
}

/** GET /green-moderation/queue — tìm theo tên sản phẩm hoặc tên shop trong hàng đợi. */
export class ModerationQueueFilterDto extends PickType(ManagedProductFilterDto, ['page', 'limit', 'search'] as const) {}

/** GET /green-moderation/products — mọi sản phẩm toàn sàn (UC-22), lọc thêm theo shop. */
export class ModerationProductFilterDto extends ManagedProductFilterDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Mã shop không hợp lệ' })
  shopId?: string;
}
