import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../common/decorators/public.decorator';
import { PackagingService } from './packaging.service';

@ApiTags('Packaging')
@Controller('packaging-options')
export class PackagingController {
  constructor(private readonly service: PackagingService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Danh sách bao bì khách được chọn khi đặt hàng (kèm phát thải ước tính g CO2e/kiện)' })
  list() {
    return this.service.list();
  }
}
