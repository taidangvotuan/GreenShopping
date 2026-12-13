import { Module } from '@nestjs/common';
import { PaymentRefundModule } from '../payment-refund/payment-refund.module';
import { PromotionsController } from './promotions/promotions.controller';
import { PromotionsService } from './promotions/promotions.service';

@Module({
  imports: [PaymentRefundModule],
  controllers: [PromotionsController],
  providers: [PromotionsService],
})
export class PromotionModule {}
