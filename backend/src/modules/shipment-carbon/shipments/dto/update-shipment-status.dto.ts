import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ShipmentEventSource, SubOrderStatus } from '../../../../generated/prisma/client';
import { trimString } from '../../../cart-order/checkout/dto/checkout.dto';

export class UpdateShipmentStatusDto {
  @IsEnum(SubOrderStatus)
  expectedStatus!: SubOrderStatus;

  @IsEnum(SubOrderStatus)
  status!: SubOrderStatus;

  @ApiPropertyOptional({ enum: ShipmentEventSource })
  @IsOptional()
  @IsEnum(ShipmentEventSource)
  source?: ShipmentEventSource;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  note?: string;
}
