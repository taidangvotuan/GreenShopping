import { Controller, DefaultValuePipe, Get, ParseIntPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth()
@Roles('ADMIN', 'STAFF')
@Controller('reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get('overview')
  @ApiOperation({
    summary: 'UC-14: tổng đơn, doanh thu, tổng CO2e, CO2e tiết kiệm, % giao xanh, điểm đã phát (7–90 ngày)',
  })
  overview(@Query('days', new DefaultValuePipe(14), ParseIntPipe) days: number) {
    return this.service.overview(Math.max(7, Math.min(90, days)));
  }
}
