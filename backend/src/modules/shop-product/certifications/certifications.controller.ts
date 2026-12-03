import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { CertificationsService } from './certifications.service';
import {
  CreateCertificationTypeDto,
  UpdateCertificationTypeDto,
} from './dto/certification-type.dto';

/** UC-20: danh mục loại chứng nhận (FSC, GRS, Organic...). */
@ApiTags('Certifications')
@ApiBearerAuth()
@Controller('certifications')
export class CertificationsController {
  constructor(private readonly service: CertificationsService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Loại chứng nhận đang sử dụng (công khai)' })
  listActive() {
    return this.service.listActive();
  }

  @Roles('STAFF', 'ADMIN')
  @Get('manage')
  @ApiOperation({ summary: 'Mọi loại chứng nhận kèm số hồ sơ đang tham chiếu (STAFF, ADMIN)' })
  listManaged() {
    return this.service.listManaged();
  }

  @Roles('SELLER', 'STAFF', 'ADMIN')
  @Get(':id/document')
  @ApiProduces('application/pdf')
  @ApiOperation({ summary: 'Tải tệp PDF chứng nhận (chủ shop hoặc nhân viên kiểm duyệt)' })
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ): Promise<void> {
    const pdf = await this.service.download(user, id);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', 'attachment; filename="chung-nhan.pdf"');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(Buffer.from(pdf));
  }

  @Roles('STAFF', 'ADMIN')
  @Post()
  @ResponseMessage('Đã thêm loại chứng nhận')
  @ApiResponse({ status: 409, description: 'Tên hoặc mã tiêu chuẩn đã tồn tại' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCertificationTypeDto) {
    return this.service.create(user, dto);
  }

  @Roles('STAFF', 'ADMIN')
  @Patch(':id')
  @ResponseMessage('Đã cập nhật loại chứng nhận')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCertificationTypeDto,
  ) {
    return this.service.update(user, id, dto);
  }

  @Roles('STAFF', 'ADMIN')
  @Delete(':id')
  @ResponseMessage('Đã xóa loại chứng nhận')
  @ApiResponse({ status: 409, description: 'Đang được sản phẩm tham chiếu — chỉ có thể ngưng sử dụng' })
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(user, id);
  }
}
