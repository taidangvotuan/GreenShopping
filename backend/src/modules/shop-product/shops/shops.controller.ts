import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ShopOwnershipGuard } from '../../../common/guards/shop-ownership.guard';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { CreateShopDto } from './dto/create-shop.dto';
import { UpdateShopDto } from './dto/update-shop.dto';
import { ShopsService } from './shops.service';

/**
 * UC-15: Customer/Seller đăng ký mở shop (PENDING) và chủ shop cập nhật thông tin shop.
 * Customer được đăng ký vì vai trò SELLER chỉ được cấp khi Staff duyệt shop đầu tiên.
 */
@ApiTags('Shops')
@ApiBearerAuth()
@Controller('shops')
export class ShopsController {
  constructor(private readonly service: ShopsService) {}

  @Roles('CUSTOMER', 'SELLER')
  @Post()
  @ResponseMessage('Đã gửi hồ sơ mở shop, vui lòng chờ duyệt')
  @ApiOperation({ summary: 'Đăng ký mở shop (PENDING)' })
  @ApiResponse({ status: 409, description: 'Slug đã dùng hoặc đã có hồ sơ chờ duyệt' })
  register(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateShopDto) {
    return this.service.register(user, dto);
  }

  @Roles('CUSTOMER', 'SELLER', 'ADMIN')
  @Get('mine')
  @ApiOperation({ summary: 'Shop của tôi (mọi trạng thái) kèm lý do từ chối và số sản phẩm' })
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.service.mine(user);
  }

  @Roles('CUSTOMER', 'SELLER', 'ADMIN')
  @UseGuards(ShopOwnershipGuard)
  @Patch(':shopId')
  @ResponseMessage('Đã cập nhật thông tin shop')
  @ApiOperation({ summary: 'Cập nhật thông tin shop (REJECTED → tự gửi duyệt lại)' })
  @ApiResponse({ status: 403, description: 'Không phải chủ shop' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body() dto: UpdateShopDto,
  ) {
    return this.service.update(user, shopId, dto);
  }
}
