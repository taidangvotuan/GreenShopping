import { Module } from '@nestjs/common';
import { AhamoveDispatchService } from './shipments/ahamove-dispatch.service';
import { AhamoveWebhookController } from './shipments/ahamove-webhook.controller';
import { AhamoveStagingAdapter } from './shipments/providers/ahamove-staging.adapter';
import { ShipmentsController } from './shipments/shipments.controller';
import { ShipmentsService } from './shipments/shipments.service';

@Module({
  controllers: [ShipmentsController, AhamoveWebhookController],
  providers: [ShipmentsService, AhamoveDispatchService, AhamoveStagingAdapter],
})
export class ShipmentCarbonModule {}
