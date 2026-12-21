import { Module } from '@nestjs/common';
import { CarbonController } from './carbon/carbon.controller';
import { CarbonService } from './carbon/carbon.service';
import { AhamoveDispatchService } from './shipments/ahamove-dispatch.service';
import { AhamoveStatusScheduler } from './shipments/ahamove-status.scheduler';
import { AhamoveWebhookController } from './shipments/ahamove-webhook.controller';
import { AhamoveStagingAdapter } from './shipments/providers/ahamove-staging.adapter';
import { ShipmentsController } from './shipments/shipments.controller';
import { ShipmentsService } from './shipments/shipments.service';

@Module({
  controllers: [ShipmentsController, AhamoveWebhookController, CarbonController],
  providers: [
    ShipmentsService,
    AhamoveDispatchService,
    AhamoveStagingAdapter,
    AhamoveStatusScheduler,
    CarbonService,
  ],
})
export class ShipmentCarbonModule {}
