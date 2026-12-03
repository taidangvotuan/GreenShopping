import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ShopOwnershipGuard } from '../../../common/guards/shop-ownership.guard';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { GreenDossierService } from '../certifications/green-dossier.service';
import { GreenEvaluationService } from '../green-evaluation/green-evaluation.service';
import { CreateProductDto } from './dto/create-product.dto';
import { ManagedProductFilterDto, ProductVisibilityDto, UpdateProductDto } from './dto/update-product.dto';
import { SellerProductsService } from './seller-products.service';

/**
 * UC-11 (<<include>> tạo/cập nhật sản phẩm, ảnh, ẩn/hiện) — Kênh người bán.
 * Mọi route có :shopId / :productId đi qua ShopOwnershipGuard: Seller không xem/sửa được dữ liệu shop khác (403).
 */
@ApiTags('Seller products')
@ApiBearerAuth()
@Roles('SELLER', 'ADMIN')
@UseGuards(ShopOwnershipGuard)
@Controller('seller')
export class SellerProductsController {
  constructor(
    private readonly products: SellerProductsService,
    private readonly dossiers: GreenDossierService,
    private readonly evaluations: GreenEvaluationService,
  ) {}

  @Get('shops/:shopId/products')
  @ApiOperation({ summary: 'Sản phẩm của shop (mọi trạng thái) kèm số hồ sơ xanh chờ duyệt' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Query() filter: ManagedProductFilterDto,
  ) {
    return this.products.listByShop(user, shopId, filter);
  }

  @Post('shops/:shopId/products')
  @ResponseMessage('Đã tạo sản phẩm nháp')
  @ApiOperation({ summary: 'Tạo sản phẩm (DRAFT) — shop phải ACTIVE' })
  @ApiResponse({ status: 403, description: 'Không phải chủ shop' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body() dto: CreateProductDto,
  ) {
    return this.products.create(user, shopId, dto);
  }

  @Get('products/:productId')
  @ApiOperation({ summary: 'Chi tiết sản phẩm + hồ sơ xanh + lịch sử GreenEvaluation + Green Score dự kiến' })
  detail(@Param('productId', ParseUUIDPipe) productId: string) {
    return this.dossiers.dossier(productId);
  }

  @Patch('products/:productId')
  @ResponseMessage('Đã cập nhật sản phẩm')
  @ApiOperation({ summary: 'Cập nhật sản phẩm (không cho phép khi đang chờ duyệt); images thay thế toàn bộ ảnh' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(user, productId, dto);
  }

  @Delete('products/:productId')
  @ResponseMessage('Đã xóa sản phẩm nháp')
  @ApiOperation({ summary: 'Xóa sản phẩm — chỉ DRAFT' })
  remove(@CurrentUser() user: AuthenticatedUser, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.products.remove(user, productId);
  }

  @Patch('products/:productId/visibility')
  @ResponseMessage('Đã cập nhật trạng thái hiển thị')
  @ApiOperation({ summary: 'ACTIVE ⇄ HIDDEN (chặn khi DRAFT / PENDING_REVIEW / SUSPENDED)' })
  visibility(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: ProductVisibilityDto,
  ) {
    return this.products.setVisibility(user, productId, dto.visible);
  }

  @Post('products/:productId/submit')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đã gửi sản phẩm và hồ sơ xanh để kiểm duyệt')
  @ApiOperation({ summary: 'Gửi duyệt: DRAFT/SUSPENDED → PENDING_REVIEW (kiểm tra tiêu chí bắt buộc)' })
  submit(@CurrentUser() user: AuthenticatedUser, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.products.submit(user, productId);
  }

  @Get('products/:productId/green-score-preview')
  @ApiOperation({ summary: 'Green Score dự kiến (không lưu, không công bố)' })
  preview(@Param('productId', ParseUUIDPipe) productId: string) {
    return this.evaluations.preview(productId);
  }
}
