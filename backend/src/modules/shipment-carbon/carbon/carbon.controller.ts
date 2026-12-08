import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../common/decorators/public.decorator';
import { CarbonService } from './carbon.service';

@ApiTags('Carbon')
@Controller('carbon')
export class CarbonController {
  constructor(private readonly service: CarbonService) {}

  @Public()
  @Get('factors')
  @ApiOperation({ summary: 'Công thức, hệ số phát thải (có phiên bản, kèm nguồn) và bảng bao bì đang dùng' })
  factors() {
    return this.service.factors();
  }
}
