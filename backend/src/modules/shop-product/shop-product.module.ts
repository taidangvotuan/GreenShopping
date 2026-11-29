import { Module } from '@nestjs/common';
import { ProductSearchService } from './products/product-search.service';
import { ProductsController } from './products/products.controller';
import { ProductsService } from './products/products.service';

/** Miền Shop & Product — hiện có danh mục sản phẩm công khai (UC-04) và thả tim. */
@Module({
  controllers: [ProductsController],
  providers: [ProductsService, ProductSearchService],
})
export class ShopProductModule {}
