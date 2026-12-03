import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { PaginationQueryDto } from '../../../common/utils/pagination.util';
import { CertificationModerationService } from '../certifications/certification-moderation.service';
import {
  ReviewGreenClaimDto,
  ReviewGreenEvidenceDto,
  ReviewGreenItemDto,
} from '../certifications/dto/review-certification.dto';
import { GreenDossierService } from '../certifications/green-dossier.service';
import { GreenExpiryScheduler } from '../green-evaluation/green-expiry.scheduler';
import {
  ModerationProductFilterDto,
  RestoreProductDto,
  SuspendProductDto,
} from './dto/product-moderation.dto';
import { ProductModerationService } from './product-moderation.service';

/**
 * UC-09 (Kiểm duyệt thông tin xanh) + UC-22 (Gỡ/khôi phục sản phẩm vi phạm) — màn hình Staff/Admin.
 * Khôi phục sản phẩm chỉ dành cho ADMIN (@Roles ở route ghi đè @Roles của controller).
 */
@ApiTags('Green moderation')
@ApiBearerAuth()
@Roles('STAFF', 'ADMIN')
@Controller('green-moderation')
export class GreenModerationController {
  constructor(
    private readonly moderation: CertificationModerationService,
    private readonly dossiers: GreenDossierService,
    private readonly products: ProductModerationService,
    private readonly expiry: GreenExpiryScheduler,
  ) {}

  @Get('queue')
  @ApiOperation({ summary: 'Hàng đợi kiểm duyệt: sản phẩm chờ duyệt hoặc có hồ sơ xanh PENDING' })
  queue(@Query() query: PaginationQueryDto) {
    return this.moderation.queue(query);
  }

  @Get('products')
  @ApiOperation({ summary: 'Tra cứu sản phẩm toàn sàn (mọi trạng thái) để tạm gỡ/khôi phục' })
  listProducts(@Query() filter: ModerationProductFilterDto) {
    return this.products.list(filter);
  }

  @Get('products/:productId')
  @ApiOperation({ summary: 'Hồ sơ xanh đầy đủ của sản phẩm (chứng nhận, minh chứng, tuyên bố, lịch sử đánh giá)' })
  dossier(@Param('productId', ParseUUIDPipe) productId: string) {
    return this.dossiers.dossier(productId);
  }

  @Patch('certifications/:id')
  @ResponseMessage('Đã ghi nhận kết quả duyệt chứng nhận')
  @ApiOperation({ summary: 'Duyệt/từ chối một ProductCertification (từ chối bắt buộc review_note)' })
  @ApiResponse({ status: 409, description: 'Hồ sơ đã được xử lý hoặc sản phẩm chưa gửi duyệt' })
  reviewCertification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewGreenItemDto,
  ) {
    return this.moderation.reviewCertification(user, id, dto);
  }

  @Patch('evidences/:id')
  @ResponseMessage('Đã ghi nhận kết quả duyệt minh chứng')
  @ApiOperation({ summary: 'Duyệt và chấm điểm minh chứng từ 0 đến 100, hoặc từ chối kèm lý do' })
  reviewEvidence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewGreenEvidenceDto,
  ) {
    return this.moderation.reviewEvidence(user, id, dto);
  }

  @Patch('claims/:id')
  @ResponseMessage('Đã ghi nhận kết quả duyệt tuyên bố xanh')
  @ApiOperation({ summary: 'Duyệt / từ chối / yêu cầu bổ sung một GreenClaim' })
  reviewClaim(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewGreenClaimDto,
  ) {
    return this.moderation.reviewClaim(user, id, dto);
  }

  @Post('products/:productId/complete')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đã hoàn tất lượt duyệt và tính Green Score')
  @ApiOperation({ summary: 'Hoàn tất lượt duyệt khi không còn hồ sơ PENDING: tạo GreenEvaluation, mở bán sản phẩm' })
  complete(@CurrentUser() user: AuthenticatedUser, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.moderation.complete(user, productId);
  }

  @Post('products/:productId/suspend')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đã tạm gỡ sản phẩm')
  @ApiOperation({ summary: 'Tạm gỡ sản phẩm vi phạm → SUSPENDED (lý do bắt buộc)' })
  suspend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SuspendProductDto,
  ) {
    return this.products.suspend(user, productId, dto.reason);
  }

  @Roles('ADMIN')
  @Post('products/:productId/restore')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đã khôi phục sản phẩm')
  @ApiOperation({ summary: 'Khôi phục sản phẩm SUSPENDED → ACTIVE (chỉ ADMIN)' })
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: RestoreProductDto,
  ) {
    return this.products.restore(user, productId, dto.note);
  }

  @Post('expiry-sweep')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đã quét hồ sơ xanh hết hạn')
  @ApiOperation({ summary: 'Chạy ngay tác vụ định kỳ: APPROVED quá hạn → EXPIRED, tính lại Green Score' })
  expirySweep() {
    return this.expiry.sweep();
  }
}
