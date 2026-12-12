import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import {
  PRODUCT_IMAGE_MIMES,
  ProductImageFilesService,
  productImageUploadLimits,
  type ProductImageUpload,
} from './product-image-files.service';

/**
 * UC-11 <<include>> ảnh sản phẩm: Seller tải ảnh từ máy (trước hoặc sau khi tạo sản phẩm), nhận về `url` để đưa
 * vào `images`. Ảnh công khai như ảnh sản phẩm nhập bằng URL.
 */
@ApiTags('Seller products')
@Controller()
export class ProductImageFilesController {
  constructor(private readonly images: ProductImageFilesService) {}

  @Post('seller/product-images')
  @ApiBearerAuth()
  @Roles('SELLER', 'ADMIN')
  @ResponseMessage('Đã tải ảnh lên')
  @UseInterceptors(FileInterceptor('image', { limits: productImageUploadLimits }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['image'],
      properties: { image: { type: 'string', format: 'binary', description: 'Một ảnh JPEG/PNG/WebP tối đa 5 MiB' } },
    },
  })
  @ApiOperation({ summary: 'Tải ảnh sản phẩm từ máy; trả về url dạng /api/product-images/:id để dùng trong images' })
  upload(@CurrentUser() user: AuthenticatedUser, @UploadedFile() file?: ProductImageUpload) {
    return this.images.upload(user, file);
  }

  @Public()
  @Get('product-images/:id')
  @ApiProduces(...PRODUCT_IMAGE_MIMES)
  @ApiOperation({ summary: 'Ảnh sản phẩm đã tải lên (công khai, cache lâu dài vì nội dung không đổi)' })
  async read(@Param('id', ParseUUIDPipe) id: string, @Res() response: Response): Promise<void> {
    const image = await this.images.read(id);
    response.setHeader('Content-Type', image.mime);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    // helmet mặc định same-origin: cho phép trang frontend (khác cổng) nhúng ảnh trực tiếp bằng <img>
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    response.send(Buffer.from(image.data));
  }
}
