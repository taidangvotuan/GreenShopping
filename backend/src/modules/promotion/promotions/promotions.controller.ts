import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CreatePromotionDto } from './dto/create-promotion.dto';
import { PromotionsService } from './promotions.service';

@ApiTags('Promotions')
@ApiBearerAuth()
@Controller('promotions')
export class PromotionsController {
  constructor(private readonly service: PromotionsService) {}

  /** UC-18: khách (kể cả chưa đăng nhập) xem các mã đang hiệu lực trên trang /promotions. */
  @Public()
  @Get()
  list() {
    return this.service.list(false);
  }

  @Get('me')
  forAccount(@CurrentUser('userId') userId: string) {
    return this.service.forAccount(userId);
  }

  @Roles('ADMIN')
  @Get('manage')
  manage() {
    return this.service.list(true);
  }

  @Roles('ADMIN')
  @Post()
  create(@Body() input: CreatePromotionDto) {
    return this.service.save(input);
  }

  @Roles('ADMIN')
  @Put(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() input: CreatePromotionDto) {
    return this.service.save(input, id);
  }
}
