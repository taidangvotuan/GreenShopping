import { Module } from '@nestjs/common';
import { ProductSearchService } from './products/product-search.service';
import { ProductsController } from './products/products.controller';
import { ProductsService } from './products/products.service';
import { ShopsController } from './shops/shops.controller';
import { ShopsService } from './shops/shops.service';

/** Miền Shop & Product — hiện có danh mục sản phẩm công khai (UC-04) và thả tim. */
@Module({
  controllers: [ProductsController, ShopsController],
  providers: [ProductsService, ProductSearchService, ShopsService],
})
export class ShopProductModule {}
