import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ShipmentEventSource, SubOrderStatus } from '../../../../generated/prisma/client';
import { trimString } from '../../../cart-order/checkout/dto/checkout.dto';

const allowedSources = [ShipmentEventSource.SELLER, ShipmentEventSource.SIMULATION, ShipmentEventSource.MANUAL];

export class UpdateShipmentStatusDto {
  @IsEnum(SubOrderStatus)
  expectedStatus!: SubOrderStatus;

  @IsEnum(SubOrderStatus)
  status!: SubOrderStatus;

  @ApiPropertyOptional({ enum: allowedSources })
  @IsOptional()
  @IsIn(allowedSources)
  source?: ShipmentEventSource;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  note?: string;
}
