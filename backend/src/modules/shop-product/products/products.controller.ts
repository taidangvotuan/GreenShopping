import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { OptionalAuth } from '../../../common/decorators/optional-auth.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ProductFilterDto } from './dto/product-filter.dto';
import { ProductSearchService } from './product-search.service';
import { ProductsService } from './products.service';

/**
 * Guest: xem danh sách / chi tiết / lọc / số lượt thích. Gửi kèm Bearer JWT hợp lệ → thêm `isFavorited`.
 * Customer: thả tim / bỏ tim. Route giữ nguyên đường dẫn cũ của Storefront (GET /products, GET /products/:id).
 */
@ApiTags('Products')
@ApiBearerAuth()
@Controller('products')
export class ProductsController {
  constructor(
    private readonly searchService: ProductSearchService,
    private readonly products: ProductsService,
  ) {}

  @OptionalAuth()
  @Get()
  @ApiOperation({ summary: 'Danh sách sản phẩm công khai: tìm kiếm, lọc, sắp xếp, phân trang + facet' })
  list(@Query() filter: ProductFilterDto, @CurrentUser('userId') viewerId: string | undefined) {
    return this.searchService.search(filter, viewerId);
  }

  @OptionalAuth()
  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết sản phẩm công khai (chỉ chứng nhận APPROVED còn hạn)' })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('userId') viewerId: string | undefined,
  ) {
    return this.products.findPublic(id, viewerId);
  }

  @Roles('CUSTOMER')
  @Post(':id/favorite')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đã cập nhật sản phẩm yêu thích')
  @ApiOperation({ summary: 'Thả tim / bỏ tim (toggle) — chỉ Customer' })
  toggleFavorite(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.toggleFavorite(userId, id);
  }
}
