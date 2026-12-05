import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../../common/utils/pagination.util';
import { ReviewShopDto } from '../shop-approval/dto/review-shop.dto';
import { ShopApprovalService } from '../shop-approval/shop-approval.service';
import { CreateShopDto } from './dto/create-shop.dto';
import { OwnShopResponseDto, ShopOwnerResponseDto, ShopResponseDto } from './dto/shop-response.dto';
import { UpdateShopDto } from './dto/update-shop.dto';
import { ShopsService } from './shops.service';

@ApiTags('Shops')
@Controller('shops')
export class ShopsController {
  constructor(
    private readonly shops: ShopsService,
    private readonly approvals: ShopApprovalService,
  ) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Danh sách cửa hàng đang hoạt động' })
  publicList(@Query() query: PaginationQueryDto) {
    return this.shops.publicList(query);
  }

  @Get('mine')
  @Roles('CUSTOMER', 'SELLER')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Danh sách cửa hàng của người bán đang đăng nhập' })
  @ApiOkResponse({ type: [OwnShopResponseDto] })
  mine(@CurrentUser('userId') ownerId: string) {
    return this.shops.mine(ownerId);
  }

  @Get('pending')
  @Roles('ADMIN', 'STAFF')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Danh sách cửa hàng đang chờ duyệt' })
  @ApiOkResponse({ type: [ShopResponseDto] })
  pending() {
    return this.shops.pending();
  }

  @Get(':shopId')
  @Public()
  @ApiOperation({ summary: 'Thông tin công khai của cửa hàng đã được duyệt' })
  @ApiOkResponse({ type: ShopResponseDto })
  publicDetail(@Param('shopId', ParseUUIDPipe) id: string) {
    return this.shops.publicDetail(id);
  }

  @Post()
  @Roles('CUSTOMER', 'SELLER')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Gửi hồ sơ cửa hàng mới để chờ duyệt' })
  @ApiCreatedResponse({ type: ShopOwnerResponseDto })
  create(@CurrentUser('userId') ownerId: string, @Body() dto: CreateShopDto) {
    return this.shops.create(ownerId, dto);
  }

  @Patch(':shopId')
  @Roles('CUSTOMER', 'SELLER')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cập nhật cửa hàng của mình. Lưu lại hồ sơ bị từ chối sẽ gửi duyệt lại.' })
  @ApiOkResponse({ type: ShopOwnerResponseDto })
  update(
    @CurrentUser('userId') ownerId: string,
    @Param('shopId', ParseUUIDPipe) id: string,
    @Body() dto: UpdateShopDto,
  ) {
    return this.shops.update(ownerId, id, dto);
  }

  @Patch(':shopId/review')
  @Roles('ADMIN', 'STAFF')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Duyệt hoặc từ chối hồ sơ cửa hàng' })
  @ApiOkResponse({ type: ShopOwnerResponseDto })
  async review(
    @CurrentUser('userId') actorUserId: string,
    @Param('shopId', ParseUUIDPipe) id: string,
    @Body() dto: ReviewShopDto,
  ) {
    const result = await this.approvals.reviewLegacy(actorUserId, id, dto);
    return result.shop;
  }
}
