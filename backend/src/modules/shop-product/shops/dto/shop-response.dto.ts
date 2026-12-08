import { ApiProperty } from '@nestjs/swagger';
import { type ProductStatus, ShopStatus } from '../../../../generated/prisma/client';

export class ShopResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: String, nullable: true }) logoUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) brandColor!: string | null;
  @ApiProperty({ type: Date, nullable: true }) verifiedAt!: Date | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ enum: ShopStatus }) status!: ShopStatus;
  @ApiProperty() rating!: number;
  @ApiProperty() shippingFee!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Tỉnh/thành gửi hàng (ước lượng CO2e)' })
  province!: string | null;
}

export class ShopOwnerResponseDto extends ShopResponseDto {
  @ApiProperty({ format: 'uuid' }) ownerId!: string;
  @ApiProperty({ type: String, nullable: true }) reviewNote!: string | null;
  @ApiProperty({ type: String, nullable: true }) rejectionReason!: string | null;
}

export type ShopProductCounts = Partial<Record<ProductStatus, number>> & { total: number };

export class OwnShopResponseDto extends ShopOwnerResponseDto {
  @ApiProperty({ type: 'object', example: { total: 3, ACTIVE: 2, DRAFT: 1 }, additionalProperties: { type: 'integer' } })
  productCounts!: ShopProductCounts;
}
