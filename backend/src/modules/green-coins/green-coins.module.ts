import { Module } from '@nestjs/common';
import { GreenPointAccountsService } from './points/green-point-accounts.service';
import { GreenPointLedgerService } from './points/green-point-ledger.service';
import { GreenPointRulesService } from './points/green-point-rules.service';
import { GreenPointsController } from './points/green-points.controller';
import { OrderPointsListener } from './points/order-points.listener';

/**
 * Green Coins (UC-08): sổ cái điểm idempotent, quy tắc tích điểm có phiên bản và listener sự kiện đơn hàng.
 * Export ledger + rules để cart-order (trừ điểm khi đặt hàng) và payment-refund (hoàn điểm khi thanh toán thất bại)
 * ghi qua cùng một cửa. Module này không import module nghiệp vụ nào khác → không có vòng phụ thuộc.
 */
@Module({
  controllers: [GreenPointsController],
  providers: [
    GreenPointLedgerService,
    GreenPointRulesService,
    GreenPointAccountsService,
    OrderPointsListener,
  ],
  exports: [GreenPointLedgerService, GreenPointRulesService],
})
export class GreenCoinsModule {}
