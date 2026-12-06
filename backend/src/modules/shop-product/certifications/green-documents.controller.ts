import { Controller, Get, Param, ParseUUIDPipe, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { GREEN_DOCUMENT_EXTENSIONS, GREEN_DOCUMENT_MIMES } from './green-document';
import { GreenDossierService, type StoredGreenDocument } from './green-dossier.service';

/**
 * Tải tệp minh chứng (PDF/ảnh) Seller đã nộp cho tiêu chí xanh hoặc tuyên bố xanh.
 * Riêng tư: chủ shop của sản phẩm hoặc Staff/Admin kiểm duyệt; luôn tải về (attachment + nosniff),
 * không hiển thị nội tuyến trên origin của API.
 */
@ApiTags('Seller green dossier')
@ApiBearerAuth()
@Roles('SELLER', 'STAFF', 'ADMIN')
@Controller('green-documents')
export class GreenDocumentsController {
  constructor(private readonly service: GreenDossierService) {}

  @Get('evidences/:id')
  @ApiProduces(...GREEN_DOCUMENT_MIMES)
  @ApiOperation({ summary: 'Tải tệp minh chứng tiêu chí (chủ shop hoặc nhân viên kiểm duyệt)' })
  async evidence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ): Promise<void> {
    send(response, await this.service.readEvidenceDocument(user, id), 'minh-chung');
  }

  @Get('claims/:id')
  @ApiProduces(...GREEN_DOCUMENT_MIMES)
  @ApiOperation({ summary: 'Tải tệp minh chứng của tuyên bố xanh (chủ shop hoặc nhân viên kiểm duyệt)' })
  async claim(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ): Promise<void> {
    send(response, await this.service.readClaimDocument(user, id), 'minh-chung-tuyen-bo');
  }
}

function send(response: Response, document: StoredGreenDocument, name: string) {
  response.setHeader('Content-Type', document.mime);
  response.setHeader('Content-Disposition', `attachment; filename="${name}.${GREEN_DOCUMENT_EXTENSIONS[document.mime]}"`);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Cache-Control', 'private, no-store');
  response.send(Buffer.from(document.file));
}
