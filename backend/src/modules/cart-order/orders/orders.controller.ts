import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { SubOrdersService } from '../sub-orders/sub-orders.service';
import { CancelSubOrderDto } from './dto/cancel-order.dto';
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
  list(
    @CurrentUser('userId') userId: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  ) {
    return this.service.list(userId, Math.max(1, Math.min(100_000, page)));
  }

  @Get(':id')
  detail(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detail(userId, id);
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
    @Body() input: CancelSubOrderDto,
  ) {
    return this.subOrders.cancelByCustomer(userId, id, subOrderId, input.reason);
  }
}
