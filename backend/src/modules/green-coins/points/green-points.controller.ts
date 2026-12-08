import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CreatePointRuleDto } from './dto/create-point-rule.dto';
import { PointHistoryFilterDto } from './dto/point-history-filter.dto';
import { GreenPointAccountsService } from './green-point-accounts.service';
import { GreenPointRulesService, POINT_VALUE } from './green-point-rules.service';

@ApiTags('Green Coins')
@ApiBearerAuth()
@Controller()
export class GreenPointsController {
  constructor(
    private readonly accounts: GreenPointAccountsService,
    private readonly rules: GreenPointRulesService,
  ) {}

  @Get('me/green-points')
  @Roles('CUSTOMER')
  @ApiOperation({ summary: 'UC-08: số dư và lịch sử Green Coins của khách đang đăng nhập' })
  history(@CurrentUser('userId') userId: string, @Query() filter: PointHistoryFilterDto) {
    return this.accounts.history(userId, filter.page ?? 1, filter.pageSize ?? 20, filter.type);
  }

  @Public()
  @Get('green-points/rules/active')
  @ApiOperation({ summary: 'Quy tắc tích điểm đang áp dụng (công khai để khách biết cách nhận điểm)' })
  async activeRule() {
    return { ...(await this.rules.active()), pointValue: POINT_VALUE };
  }

  @Get('green-points/rules')
  @Roles('ADMIN', 'STAFF')
  @ApiOperation({ summary: 'Lịch sử các phiên bản quy tắc tích điểm' })
  ruleHistory() {
    return this.rules.history();
  }

  @Put('green-points/rules')
  @Roles('ADMIN')
  @ResponseMessage('Đã công bố quy tắc tích điểm mới')
  @ApiOperation({ summary: 'ADMIN công bố phiên bản quy tắc mới (không sửa phiên bản cũ)' })
  publishRule(@CurrentUser('userId') actorUserId: string, @Body() input: CreatePointRuleDto) {
    return this.rules.publish(actorUserId, input);
  }

  @Get('green-points/summary')
  @Roles('ADMIN', 'STAFF')
  @ApiOperation({ summary: 'Tổng quan điểm đã phát, đã tiêu, đang lưu hành' })
  summary() {
    return this.accounts.summary();
  }
}
