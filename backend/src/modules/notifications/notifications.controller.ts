import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { MarkNotificationsSeenDto } from './dto/mark-seen.dto';
import { NotificationListDto } from './dto/notification-response.dto';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Roles('CUSTOMER', 'SELLER', 'STAFF', 'ADMIN')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Thông báo 30 ngày gần nhất theo vai trò của người đang đăng nhập' })
  @ApiOkResponse({ type: NotificationListDto })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.list(user);
  }

  @Post('seen')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đánh dấu đã xem các thông báo đến mốc `until`' })
  markSeen(@CurrentUser('userId') userId: string, @Body() input: MarkNotificationsSeenDto) {
    return this.service.markSeen(userId, new Date(input.until));
  }
}
