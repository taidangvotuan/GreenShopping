import { Module } from '@nestjs/common';
import { PaymentsController } from './payments/payments.controller';
import { PaymentsService } from './payments/payments.service';
import { VnpaySandboxAdapter } from './payments/vnpay-sandbox.adapter';

@Module({
  controllers: [PaymentsController],
  providers: [PaymentsService, VnpaySandboxAdapter],
  exports: [PaymentsService],
})
export class PaymentRefundModule {}
