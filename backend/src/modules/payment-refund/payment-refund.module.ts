import { Module } from '@nestjs/common';
import { GreenCoinsModule } from '../green-coins/green-coins.module';
import { PaymentsController } from './payments/payments.controller';
import { PaymentsService } from './payments/payments.service';
import { VnpaySandboxAdapter } from './payments/vnpay-sandbox.adapter';
import { RefundsController } from './refunds/refunds.controller';
import { RefundsService } from './refunds/refunds.service';

@Module({
  imports: [GreenCoinsModule],
  controllers: [PaymentsController, RefundsController],
  providers: [PaymentsService, VnpaySandboxAdapter, RefundsService],
  exports: [PaymentsService],
})
export class PaymentRefundModule {}
