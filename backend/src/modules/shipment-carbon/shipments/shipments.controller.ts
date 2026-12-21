import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { ShipmentFilterDto } from './dto/shipment-filter.dto';
import { ShipmentPageResponseDto, ShipmentProgressResponseDto } from './dto/shipment-response.dto';
import { FallbackToSimulationDto, UpdateShipmentStatusDto } from './dto/update-shipment-status.dto';
import { ShipmentsService } from './shipments.service';

@ApiTags('Shipments')
@ApiBearerAuth()
@Roles('ADMIN', 'STAFF', 'SELLER')
@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly service: ShipmentsService) {}

  @Get()
  @ApiOkResponse({ type: ShipmentPageResponseDto })
  list(@CurrentUser() user: AuthenticatedUser, @Query() filter: ShipmentFilterDto) {
    return this.service.list(user, filter);
  }

  @Patch(':subOrderId/status')
  @ApiOkResponse({ type: ShipmentProgressResponseDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subOrderId', ParseUUIDPipe) id: string,
    @Body() input: UpdateShipmentStatusDto,
  ) {
    return this.service.update(user, id, input);
  }

  @Post(':subOrderId/dispatch')
  @HttpCode(200)
  @ApiOkResponse({ type: ShipmentProgressResponseDto })
  dispatch(@CurrentUser() user: AuthenticatedUser, @Param('subOrderId', ParseUUIDPipe) id: string) {
    return this.service.dispatch(user, id);
  }

  @Roles('ADMIN', 'STAFF')
  @Post(':subOrderId/fallback-simulation')
  @HttpCode(200)
  @ApiOkResponse({ type: ShipmentProgressResponseDto })
  fallbackToSimulation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subOrderId', ParseUUIDPipe) id: string,
    @Body() input: FallbackToSimulationDto,
  ) {
    return this.service.fallbackToSimulation(user, id, input.note);
  }
}
