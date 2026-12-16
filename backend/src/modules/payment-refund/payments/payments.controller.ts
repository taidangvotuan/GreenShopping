import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { PaymentStatus } from '../../../generated/prisma/client';
import {
  LateVnpayPaymentPageResponseDto,
  LateVnpayPaymentResponseDto,
  ResolveLateVnpayDto,
} from './dto/late-vnpay-resolution.dto';
import { MockPaymentResultDto } from './dto/payment-callback.dto';
import { MOCK_PAYMENT_DISABLED_MESSAGE, PaymentsService } from './payments.service';

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Roles('ADMIN')
  @Get('manage')
  @ApiOkResponse({ type: LateVnpayPaymentPageResponseDto })
  manage(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('status', new ParseEnumPipe(PaymentStatus, { optional: true })) status?: PaymentStatus,
  ) {
    return this.service.manage(Math.max(1, Math.min(100_000, page)), status);
  }

  @Roles('ADMIN')
  @Post(':orderId/reconcile-cod')
  @HttpCode(200)
  reconcileCod(
    @CurrentUser('userId') adminId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.service.reconcileCod(orderId, adminId);
  }

  /** GS-06: ghi nhận đã xử lý ca VNPAY báo thành công sau khi đơn hết hạn / bị hủy. */
  @Roles('ADMIN')
  @Post(':orderId/late-vnpay-resolution')
  @HttpCode(200)
  @ApiOkResponse({ type: LateVnpayPaymentResponseDto })
  resolveLateVnpay(
    @CurrentUser('userId') adminId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() input: ResolveLateVnpayDto,
  ) {
    return this.service.resolveLateVnpay(orderId, adminId, input);
  }

  @Roles('CUSTOMER')
  @Post(':orderId/vnpay-url')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  vnpayUrl(
    @CurrentUser('userId') userId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Req() request: Request,
  ) {
    return this.service.createVnpayUrl(
      userId,
      orderId,
      request.socket.remoteAddress ?? '',
    );
  }

  @Public()
  @Get('vnpay/ipn')
  @ApiExcludeEndpoint()
  async vnpayIpn(@Req() request: Request, @Res() response: Response) {
    const result = await this.service.vnpayIpn(request.query);
    // VNPAY đọc JSON trực tiếp, không dùng envelope của API GreenShopping.
    response.set('Cache-Control', 'no-store').status(200).json(result);
  }

  @Public()
  @Get('vnpay/return')
  @ApiExcludeEndpoint()
  async vnpayReturn(@Req() request: Request, @Res() response: Response) {
    const url = await this.service.vnpayReturnUrl(request.query);
    response.set('Cache-Control', 'no-store').redirect(302, url);
  }

  @Roles('CUSTOMER')
  @Post(':orderId/mock-result')
  mockResult(
    @CurrentUser('userId') userId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() input: MockPaymentResultDto,
  ) {
    // SECURITY (NV-01): ngoài môi trường demo, endpoint mô phỏng coi như không tồn tại
    if (!this.service.mockEnabled) throw new NotFoundException(MOCK_PAYMENT_DISABLED_MESSAGE);
    return this.service.resolve(userId, orderId, input.outcome);
  }
}
