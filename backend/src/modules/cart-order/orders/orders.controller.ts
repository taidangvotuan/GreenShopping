import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { SubOrdersService } from '../sub-orders/sub-orders.service';
import { CancelOrderDto } from './dto/cancel-order.dto';
import { OrderFilterDto } from './dto/order-filter.dto';
import { OrderPagePaymentResponseDto, OrderPaymentResponseDto } from './dto/order-response.dto';
import { OrdersService } from './orders.service';

@ApiTags('Orders')
@ApiBearerAuth()
@Roles('CUSTOMER')
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly service: OrdersService,
    private readonly subOrders: SubOrdersService,
  ) {}

  @Get()
  @ApiOkResponse({ type: OrderPagePaymentResponseDto })
  list(
    @CurrentUser('userId') userId: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  ) {
    return this.service.list(userId, Math.max(1, Math.min(100_000, page)));
  }

  @Get('manage')
  @Roles('ADMIN', 'STAFF')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'UC-21: tra cứu đơn tổng toàn sàn' })
  @ApiOkResponse({ type: OrderPagePaymentResponseDto })
  manage(@Query() filter: OrderFilterDto) {
    return this.service.manage(filter);
  }

  @Get('manage/:id')
  @Roles('ADMIN', 'STAFF')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'UC-21: xem chi tiết đơn tổng và các đơn con' })
  @ApiOkResponse({ type: OrderPaymentResponseDto })
  managedDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.managedDetail(id);
  }

  @Get(':id')
  @ApiOkResponse({ type: OrderPaymentResponseDto })
  detail(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(userId, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ResponseMessage('Đã hủy toàn bộ đơn hàng')
  @ApiOperation({ summary: 'UC-07: hủy cả đơn hàng khi mọi đơn con còn đang xử lý' })
  @ApiResponse({ status: 200, description: 'Đã hủy toàn bộ đơn hàng' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy đơn hàng của khách' })
  @ApiResponse({ status: 409, description: 'Đơn hàng không còn đủ điều kiện hủy toàn bộ' })
  cancelOrder(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CancelOrderDto,
  ) {
    return this.subOrders.cancelAllByCustomer(userId, id, input.reason);
  }

  @Post(':id/sub-orders/:subOrderId/cancel')
  @HttpCode(200)
  @ResponseMessage('Đã hủy đơn con')
  @ApiOperation({
    summary: 'UC-07: hủy một đơn con khi còn PROCESSING (hoàn kho, hoàn điểm, tạo yêu cầu hoàn tiền nếu đã trả online)',
  })
  cancel(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('subOrderId', ParseUUIDPipe) subOrderId: string,
    @Body() input: CancelOrderDto,
  ) {
    return this.subOrders.cancelByCustomer(userId, id, subOrderId, input.reason);
  }
}
