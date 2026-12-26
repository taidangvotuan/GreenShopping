import { Module } from '@nestjs/common';
import { ShopProductModule } from '../shop-product/shop-product.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({ imports: [ShopProductModule], controllers: [NotificationsController], providers: [NotificationsService] })
export class NotificationsModule {}
