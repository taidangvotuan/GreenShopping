import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RefundStatus } from '../../../generated/prisma/client';
import { CompleteRefundDto } from './dto/review-refund.dto';
import { RefundsService } from './refunds.service';

@ApiTags('Refunds')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('refunds')
export class RefundsController {
  constructor(private readonly service: RefundsService) {}

  @Get()
  @ApiOperation({ summary: 'UC-19: danh sách yêu cầu hoàn tiền (PENDING trước)' })
  list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('status', new ParseEnumPipe(RefundStatus, { optional: true })) status?: RefundStatus,
  ) {
    return this.service.list(Math.max(1, Math.min(100_000, page)), status);
  }

  @Patch(':id/complete')
  @ResponseMessage('Đã ghi nhận hoàn tiền')
  @ApiOperation({ summary: 'UC-19: Admin xác nhận đã hoàn tiền (demo — không gọi cổng thanh toán thật)' })
  complete(
    @CurrentUser('userId') actorUserId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CompleteRefundDto,
  ) {
    return this.service.complete(actorUserId, id, input.note);
  }
}
