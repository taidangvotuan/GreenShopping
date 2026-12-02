import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

/** UC-10: Staff/Admin quản lý danh mục 2 cấp; cây danh mục ACTIVE công khai cho Storefront và Seller. */
@ApiTags('Categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly service: CategoriesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Cây danh mục đang hoạt động (công khai)' })
  tree() {
    return this.service.publicTree();
  }

  @Roles('STAFF', 'ADMIN')
  @Get('manage')
  @ApiOperation({ summary: 'Cây danh mục đầy đủ kèm số sản phẩm (STAFF, ADMIN)' })
  manage() {
    return this.service.manageTree();
  }

  @Roles('STAFF', 'ADMIN')
  @Post()
  @ResponseMessage('Đã tạo danh mục')
  @ApiOperation({ summary: 'Tạo danh mục gốc hoặc danh mục con (tối đa 2 cấp)' })
  @ApiResponse({ status: 409, description: 'Tên trùng trong cùng cấp hoặc slug đã tồn tại' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCategoryDto) {
    return this.service.create(user, dto);
  }

  @Roles('STAFF', 'ADMIN')
  @Patch(':id')
  @ResponseMessage('Đã cập nhật danh mục')
  @ApiOperation({ summary: 'Đổi tên/slug, chuyển cấp, ẩn/hiện danh mục (ẩn cha → ẩn cả con)' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.service.update(user, id, dto);
  }

  @Roles('STAFF', 'ADMIN')
  @Delete(':id')
  @ResponseMessage('Đã xóa danh mục')
  @ApiOperation({ summary: 'Xóa danh mục — chặn (409) khi còn danh mục con hoặc sản phẩm tham chiếu' })
  @ApiResponse({ status: 409, description: 'Danh mục đang được tham chiếu' })
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(user, id);
  }
}
