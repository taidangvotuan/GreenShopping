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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ShopOwnershipGuard } from '../../../common/guards/shop-ownership.guard';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import {
  SubmitCertificationDto,
  SubmitClaimDto,
  SubmitEvidenceDto,
  UpdateClaimDto,
} from './dto/submit-certification.dto';
import { GreenDossierService } from './green-dossier.service';

/** UC-11 <<extend>>: Seller khai báo ProductCertification, ProductGreenEvidence, GreenClaim cho sản phẩm của mình. */
@ApiTags('Seller green dossier')
@ApiBearerAuth()
@Roles('SELLER', 'ADMIN')
@Controller('seller')
export class SellerGreenDossierController {
  constructor(private readonly service: GreenDossierService) {}

  @Get('green-alerts')
  @ApiOperation({ summary: 'Hồ sơ cần xử lý: bị từ chối, hết hạn, sắp hết hạn, cần bổ sung, sản phẩm bị tạm gỡ' })
  alerts(@CurrentUser() user: AuthenticatedUser) {
    return this.service.alerts(user);
  }

  @UseGuards(ShopOwnershipGuard)
  @Post('products/:productId/certifications')
  @ResponseMessage('Đã khai báo chứng nhận, chờ kiểm duyệt')
  @ApiOperation({ summary: 'Khai báo chứng nhận (PENDING); nộp lại cùng loại → version_no tăng' })
  submitCertification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SubmitCertificationDto,
  ) {
    return this.service.submitCertification(user, productId, dto);
  }

  @UseGuards(ShopOwnershipGuard)
  @Delete('products/:productId/certifications/:itemId')
  @ResponseMessage('Đã rút hồ sơ chứng nhận')
  withdrawCertification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.service.withdrawCertification(user, productId, itemId);
  }

  @UseGuards(ShopOwnershipGuard)
  @Post('products/:productId/evidences')
  @ResponseMessage('Đã khai báo minh chứng, chờ kiểm duyệt')
  @ApiOperation({ summary: 'Khai báo minh chứng cho một tiêu chí đang áp dụng (PENDING)' })
  submitEvidence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SubmitEvidenceDto,
  ) {
    return this.service.submitEvidence(user, productId, dto);
  }

  @UseGuards(ShopOwnershipGuard)
  @Delete('products/:productId/evidences/:itemId')
  @ResponseMessage('Đã rút minh chứng')
  withdrawEvidence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.service.withdrawEvidence(user, productId, itemId);
  }

  @UseGuards(ShopOwnershipGuard)
  @Post('products/:productId/claims')
  @ResponseMessage('Đã gửi tuyên bố xanh, chờ kiểm duyệt')
  submitClaim(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SubmitClaimDto,
  ) {
    return this.service.submitClaim(user, productId, dto);
  }

  @UseGuards(ShopOwnershipGuard)
  @Patch('products/:productId/claims/:itemId')
  @ResponseMessage('Đã cập nhật và gửi lại tuyên bố xanh')
  @ApiOperation({ summary: 'Sửa tuyên bố PENDING/NEEDS_INFO → PENDING' })
  updateClaim(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateClaimDto,
  ) {
    return this.service.updateClaim(user, productId, itemId, dto);
  }

  @UseGuards(ShopOwnershipGuard)
  @Post('products/:productId/claims/:itemId/withdraw')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đã rút tuyên bố xanh')
  withdrawClaim(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.service.withdrawClaim(user, productId, itemId);
  }
}
