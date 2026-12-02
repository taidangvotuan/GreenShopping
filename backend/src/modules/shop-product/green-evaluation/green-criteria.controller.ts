import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { PublishGreenCriteriaDto } from './dto/publish-green-criteria.dto';
import { GreenCriteriaService } from './green-criteria.service';

/** UC-20: tiêu chí xanh. Bộ đang áp dụng công khai (minh bạch cách chấm); chỉ ADMIN công bố phiên bản mới. */
@ApiTags('Green criteria')
@ApiBearerAuth()
@Controller('green-criteria')
export class GreenCriteriaController {
  constructor(private readonly service: GreenCriteriaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Bộ tiêu chí xanh đang áp dụng (công khai)' })
  active() {
    return this.service.active();
  }

  @Roles('STAFF', 'ADMIN')
  @Get('versions')
  @ApiOperation({ summary: 'Lịch sử các phiên bản bộ tiêu chí (STAFF, ADMIN)' })
  versions() {
    return this.service.versions();
  }

  @Roles('ADMIN')
  @Put()
  @ResponseMessage('Đã công bố phiên bản bộ tiêu chí mới')
  @ApiOperation({
    summary: 'Công bố bộ tiêu chí mới (ADMIN): tổng trọng số = 100, đóng phiên bản cũ, tạo rule_version mới',
  })
  publish(@CurrentUser() user: AuthenticatedUser, @Body() dto: PublishGreenCriteriaDto) {
    return this.service.publish(user, dto);
  }
}
