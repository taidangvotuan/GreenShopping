import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { AddressesService } from './addresses.service';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';

/** UC-03 — sổ địa chỉ của khách; checkout đọc lại qua GET /checkout/addresses. */
@ApiTags('Addresses')
@ApiBearerAuth()
@Roles('CUSTOMER')
@Controller('addresses')
export class AddressesController {
  constructor(private readonly service: AddressesService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách địa chỉ (mặc định đứng đầu)' })
  list(@CurrentUser('userId') userId: string) {
    return this.service.list(userId);
  }

  @Post()
  @ResponseMessage('Đã thêm địa chỉ')
  create(@CurrentUser('userId') userId: string, @Body() input: CreateAddressDto) {
    return this.service.create(userId, input);
  }

  @Patch(':id')
  @ResponseMessage('Đã cập nhật địa chỉ')
  update(
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateAddressDto,
  ) {
    return this.service.update(userId, id, input);
  }

  @Patch(':id/default')
  @ResponseMessage('Đã đặt làm địa chỉ mặc định')
  setDefault(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.setDefault(userId, id);
  }

  @Delete(':id')
  @ResponseMessage('Đã xóa địa chỉ')
  remove(@CurrentUser('userId') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(userId, id);
  }
}
