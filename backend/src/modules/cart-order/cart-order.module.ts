import { Module } from '@nestjs/common';
import { GreenCoinsModule } from '../green-coins/green-coins.module';
import { PaymentRefundModule } from '../payment-refund/payment-refund.module';
import { CartController } from './cart/cart.controller';
import { CartService } from './cart/cart.service';
import { CheckoutController } from './checkout/checkout.controller';
import { CheckoutValidationService } from './checkout/checkout-validation.service';
import { CheckoutService } from './checkout/checkout.service';
import { OrdersController } from './orders/orders.controller';
import { OrdersService } from './orders/orders.service';
import { PackagingController } from './packaging/packaging.controller';
import { PackagingService } from './packaging/packaging.service';
import { SubOrdersService } from './sub-orders/sub-orders.service';

@Module({
  imports: [PaymentRefundModule, GreenCoinsModule],
  // GET /products, /products/:id (công khai) thuộc ShopProductModule
  controllers: [CartController, CheckoutController, OrdersController, PackagingController],
  providers: [
    CartService,
    CheckoutValidationService,
    CheckoutService,
    OrdersService,
    SubOrdersService,
    PackagingService,
  ],
})
export class CartOrderModule {}
