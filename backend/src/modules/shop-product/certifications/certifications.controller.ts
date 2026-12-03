import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { CertificationModerationService } from './certification-moderation.service';
import {
  CertificationsService,
  MAX_CERTIFICATION_PDF_BYTES,
  type CertificationPdfUpload,
} from './certifications.service';
import { ReviewCertificationDto } from './dto/review-certification.dto';
import { SubmitCertificationDto } from './dto/submit-certification.dto';

@ApiTags('Certifications')
@ApiBearerAuth()
@Controller('certifications')
export class CertificationsController {
  constructor(
    private readonly certifications: CertificationsService,
    private readonly moderation: CertificationModerationService,
  ) {}

  @Get('seller')
  @Roles('SELLER')
  seller(@CurrentUser('userId') ownerId: string) {
    return this.certifications.seller(ownerId);
  }

  @Post('products/:productId')
  @Roles('SELLER')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: [
        'certificationId',
        'certificateNumber',
        'issuedAt',
        'expiresAt',
      ],
      oneOf: [{ required: ['document'] }, { required: ['documentUrl'] }],
      properties: {
        certificationId: { type: 'string', format: 'uuid' },
        certificateNumber: { type: 'string', maxLength: 150 },
        issuedAt: { type: 'string', format: 'date' },
        expiresAt: { type: 'string', format: 'date' },
        documentUrl: { type: 'string', format: 'uri', maxLength: 2048 },
        document: {
          type: 'string',
          format: 'binary',
          description: 'Một tệp PDF tối đa 5 MiB',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('document', {
      limits: {
        files: 1,
        fields: 5,
        parts: 7,
        fieldSize: 8192,
        fileSize: MAX_CERTIFICATION_PDF_BYTES + 1,
      },
    }),
  )
  submit(
    @CurrentUser('userId') ownerId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: SubmitCertificationDto,
    @UploadedFile() file?: CertificationPdfUpload,
  ) {
    return this.certifications.submit(ownerId, productId, dto, file);
  }

  @Get('review')
  @Roles('ADMIN', 'STAFF')
  pending() {
    return this.moderation.pending();
  }

  @Patch(':id/review')
  @Roles('ADMIN', 'STAFF')
  review(
    @CurrentUser('userId') actorUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewCertificationDto,
  ) {
    return this.moderation.review(actorUserId, id, dto);
  }

  @Get(':id/document')
  @Roles('SELLER', 'ADMIN', 'STAFF')
  @ApiProduces('application/pdf')
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ): Promise<void> {
    const pdf = await this.certifications.download(user, id);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      'attachment; filename="chung-nhan.pdf"',
    );
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(Buffer.from(pdf));
  }
}
