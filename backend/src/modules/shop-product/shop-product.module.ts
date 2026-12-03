import { Module } from '@nestjs/common';
import { CertificationModerationService } from './certifications/certification-moderation.service';
import { CertificationsController } from './certifications/certifications.controller';
import { CertificationsService } from './certifications/certifications.service';
import { ProductSearchService } from './products/product-search.service';
import { ProductsController } from './products/products.controller';
import { ProductsService } from './products/products.service';
import { ShopsController } from './shops/shops.controller';
import { ShopsService } from './shops/shops.service';

@Module({
  controllers: [ProductsController, ShopsController, CertificationsController],
  providers: [
    ProductsService,
    ProductSearchService,
    ShopsService,
    CertificationsService,
    CertificationModerationService,
  ],
})
export class ShopProductModule {}
