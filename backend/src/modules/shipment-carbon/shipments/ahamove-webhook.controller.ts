import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { Public } from '../../../common/decorators/public.decorator';
import { parseAhamoveWebhookEvent } from './ahamove-webhook-event';
import { ShipmentsService } from './shipments.service';

export const AHAMOVE_WEBHOOK_HEADER = 'x-ahamove-webhook-token';

@Controller('shipments/webhooks')
export class AhamoveWebhookController {
  constructor(
    private readonly config: ConfigService,
    private readonly shipments: ShipmentsService,
  ) {}

  @Public()
  @Post('ahamove')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async receive(
    @Headers(AHAMOVE_WEBHOOK_HEADER) token: string | string[] | undefined,
    @Body() payload: unknown,
  ) {
    if (this.config.get<boolean>('AHAMOVE_STAGING_ENABLED') !== true) {
      throw new NotFoundException();
    }

    const expected = this.config.get<string>('AHAMOVE_STAGING_WEBHOOK_TOKEN');
    if (
      !expected ||
      typeof token !== 'string' ||
      !token ||
      !timingSafeEqual(
        createHash('sha256').update(expected).digest(),
        createHash('sha256').update(token).digest(),
      )
    ) {
      throw new UnauthorizedException('Không thể xác thực webhook Ahamove.');
    }

    const event = parseAhamoveWebhookEvent(payload);
    if (event) await this.shipments.applyAhamoveStatus(event);
    return { received: true };
  }
}
