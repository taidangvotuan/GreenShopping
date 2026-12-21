import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601 } from 'class-validator';

export class MarkNotificationsSeenDto {
  /** Thời điểm của thông báo mới nhất đang hiện: tin đến sau mốc này vẫn được tính là chưa đọc. */
  @ApiProperty({ format: 'date-time' })
  @IsISO8601({ strict: true })
  until!: string;
}
