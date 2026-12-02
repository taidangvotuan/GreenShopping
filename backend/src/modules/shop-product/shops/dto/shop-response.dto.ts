import { ApiProperty } from '@nestjs/swagger';
import { ShopStatus } from '../../../../generated/prisma/client';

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
}

export class OwnShopResponseDto extends ShopResponseDto {
  @ApiProperty({ type: String, nullable: true }) rejectionReason!: string | null;
}
