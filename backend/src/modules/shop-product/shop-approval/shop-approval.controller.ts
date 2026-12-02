import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { RejectShopDto, ShopApprovalFilterDto } from './dto/review-shop.dto';
import { ShopApprovalService } from './shop-approval.service';

/** UC-15 (Staff/Admin): hàng đợi duyệt hồ sơ mở shop. */
@ApiTags('Shop approvals')
@ApiBearerAuth()
@Roles('STAFF', 'ADMIN')
@Controller('shop-approvals')
export class ShopApprovalController {
  constructor(private readonly service: ShopApprovalService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách hồ sơ shop theo trạng thái (mặc định PENDING)' })
  list(@Query() filter: ShopApprovalFilterDto) {
    return this.service.list(filter);
  }

  @Post(':shopId/approve')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đã duyệt shop')
  @ApiOperation({ summary: 'Duyệt shop: PENDING → ACTIVE, ghi verified_at, cấp vai trò SELLER nếu cần' })
  @ApiResponse({ status: 409, description: 'Hồ sơ không còn ở trạng thái chờ duyệt' })
  approve(@CurrentUser() user: AuthenticatedUser, @Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.service.approve(user, shopId);
  }

  @Post(':shopId/reject')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đã từ chối hồ sơ shop')
  @ApiOperation({ summary: 'Từ chối shop: PENDING → REJECTED kèm lý do bắt buộc' })
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body() dto: RejectShopDto,
  ) {
    return this.service.reject(user, shopId, dto.reason);
  }
}
