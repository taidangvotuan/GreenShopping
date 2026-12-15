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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ShopOwnershipGuard } from '../../../common/guards/shop-ownership.guard';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { MAX_CERTIFICATION_PDF_BYTES, type CertificationPdfUpload } from './certification-document';
import { greenDocumentUploadLimits, type GreenDocumentUpload } from './green-document';
import {
  SubmitCertificationDto,
  SubmitClaimDto,
  SubmitEvidenceDto,
  UpdateClaimDto,
} from './dto/submit-certification.dto';
import { GreenDossierService } from './green-dossier.service';

const claimBodySchema = (required: string[]) => ({
  type: 'object' as const,
  required,
  properties: {
    claimType: { type: 'string', enum: ['RECYCLED', 'ORGANIC', 'LOW_CARBON'] },
    claimTitle: { type: 'string', maxLength: 200 },
    claimContent: { type: 'string', maxLength: 5000 },
    evidenceUrl: { type: 'string', maxLength: 2000, description: 'Không gửi cùng tệp `document`' },
    document: { type: 'string', format: 'binary', description: 'Một tệp PDF/JPEG/PNG/WebP tối đa 5 MiB' },
  },
});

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
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['certificationId', 'certificateNumber', 'issuedAt', 'expiresAt'],
      oneOf: [{ required: ['document'] }, { required: ['documentUrl'] }],
      properties: {
        certificationId: { type: 'string', format: 'uuid' },
        certificateNumber: { type: 'string', maxLength: 150 },
        issuedAt: { type: 'string', format: 'date' },
        expiresAt: { type: 'string', format: 'date' },
        documentUrl: { type: 'string', maxLength: 2000 },
        document: { type: 'string', format: 'binary', description: 'Một tệp PDF tối đa 5 MiB' },
      },
    },
  })
  @UseInterceptors(FileInterceptor('document', {
    limits: { files: 1, fields: 5, parts: 7, fieldSize: 8192, fileSize: MAX_CERTIFICATION_PDF_BYTES + 1 },
  }))
  submitCertification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SubmitCertificationDto,
    @UploadedFile() file?: CertificationPdfUpload,
  ) {
    return this.service.submitCertification(user, productId, dto, file);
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
  @ApiOperation({ summary: 'Khai báo minh chứng cho một tiêu chí đang áp dụng (PENDING); URL hoặc tệp PDF/ảnh' })
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['criterionId', 'validFrom', 'validTo'],
      oneOf: [{ required: ['document'] }, { required: ['documentUrl'] }],
      properties: {
        criterionId: { type: 'string', format: 'uuid' },
        documentUrl: { type: 'string', maxLength: 2000 },
        document: { type: 'string', format: 'binary', description: 'Một tệp PDF/JPEG/PNG/WebP tối đa 5 MiB' },
        description: { type: 'string', maxLength: 2000 },
        source: { type: 'string', maxLength: 255 },
        validFrom: { type: 'string', format: 'date', description: 'Ngày bất kỳ; tương lai thì tính điểm công bố từ ngày đó' },
        validTo: { type: 'string', format: 'date' },
      },
    },
  })
  @UseInterceptors(FileInterceptor('document', { limits: greenDocumentUploadLimits(6) }))
  submitEvidence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SubmitEvidenceDto,
    @UploadedFile() file?: GreenDocumentUpload,
  ) {
    return this.service.submitEvidence(user, productId, dto, file);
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
  @ApiOperation({ summary: 'Gửi tuyên bố xanh (PENDING); tài liệu minh chứng không bắt buộc: URL hoặc tệp PDF/ảnh' })
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({ schema: claimBodySchema(['claimType', 'claimTitle', 'claimContent']) })
  @UseInterceptors(FileInterceptor('document', { limits: greenDocumentUploadLimits(4) }))
  submitClaim(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SubmitClaimDto,
    @UploadedFile() file?: GreenDocumentUpload,
  ) {
    return this.service.submitClaim(user, productId, dto, file);
  }

  @UseGuards(ShopOwnershipGuard)
  @Patch('products/:productId/claims/:itemId')
  @ResponseMessage('Đã cập nhật và gửi lại tuyên bố xanh')
  @ApiOperation({
    summary: 'Sửa tuyên bố PENDING/NEEDS_INFO → PENDING; gửi URL hoặc tệp mới để thay tài liệu, bỏ trống để giữ nguyên',
  })
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({ schema: claimBodySchema([]) })
  @UseInterceptors(FileInterceptor('document', { limits: greenDocumentUploadLimits(4) }))
  updateClaim(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateClaimDto,
    @UploadedFile() file?: GreenDocumentUpload,
  ) {
    return this.service.updateClaim(user, productId, itemId, dto, file);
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
