import { Module } from '@nestjs/common';
import { ShopOwnershipGuard } from '../../common/guards/shop-ownership.guard';
import { CategoriesController } from './categories/categories.controller';
import { CategoriesService } from './categories/categories.service';
import { CertificationModerationService } from './certifications/certification-moderation.service';
import { CertificationsController } from './certifications/certifications.controller';
import { CertificationsService } from './certifications/certifications.service';
import { GreenDocumentsController } from './certifications/green-documents.controller';
import { GreenDossierService } from './certifications/green-dossier.service';
import { SellerGreenDossierController } from './certifications/seller-green-dossier.controller';
import { GreenCriteriaController } from './green-evaluation/green-criteria.controller';
import { GreenCriteriaService } from './green-evaluation/green-criteria.service';
import { GreenEvaluationService } from './green-evaluation/green-evaluation.service';
import { GreenExpiryScheduler } from './green-evaluation/green-expiry.scheduler';
import { GreenModerationController } from './moderation/green-moderation.controller';
import { ProductModerationService } from './moderation/product-moderation.service';
import { ProductImageFilesController } from './products/product-image-files.controller';
import { ProductImageFilesService } from './products/product-image-files.service';
import { ProductImagesService } from './products/product-images.service';
import { ProductSearchService } from './products/product-search.service';
import { ProductsController } from './products/products.controller';
import { ProductsService } from './products/products.service';
import { SellerProductsController } from './products/seller-products.controller';
import { SellerProductsService } from './products/seller-products.service';
import { ShopApprovalController } from './shop-approval/shop-approval.controller';
import { ShopApprovalService } from './shop-approval/shop-approval.service';
import { ShopsController } from './shops/shops.controller';
import { ShopsService } from './shops/shops.service';

/**
 * Miền Shop & Product:
 *  - UC-04: danh mục sản phẩm công khai + thả tim (ProductsController);
 *  - UC-10: danh mục 2 cấp; UC-20: loại chứng nhận + bộ tiêu chí xanh có phiên bản;
 *  - UC-15: đăng ký/cập nhật shop + duyệt shop;
 *  - UC-11: sản phẩm và hồ sơ xanh của Seller; UC-09: kiểm duyệt + Green Score + tác vụ hết hạn;
 *  - UC-22: tạm gỡ / khôi phục sản phẩm vi phạm.
 */
@Module({
  controllers: [
    ProductsController,
    ShopsController,
    CategoriesController,
    CertificationsController,
    GreenCriteriaController,
    GreenModerationController,
    SellerProductsController,
    SellerGreenDossierController,
    GreenDocumentsController,
    ProductImageFilesController,
    ShopApprovalController,
  ],
  providers: [
    ProductsService,
    ProductSearchService,
    ShopsService,
    CategoriesService,
    CertificationsService,
    GreenCriteriaService,
    GreenEvaluationService,
    GreenExpiryScheduler,
    GreenDossierService,
    CertificationModerationService,
    ProductModerationService,
    ProductImagesService,
    ProductImageFilesService,
    SellerProductsService,
    ShopApprovalService,
    ShopOwnershipGuard,
  ],
  // Chuông thông báo của người bán dùng lại cảnh báo hạn hồ sơ xanh (GreenDossierService.alerts).
  exports: [GreenDossierService],
})
export class ShopProductModule {}
