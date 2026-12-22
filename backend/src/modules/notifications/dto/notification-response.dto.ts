import { ApiProperty } from '@nestjs/swagger';

/** GREEN_COINS: điểm được cộng/hoàn (khách) · GREEN_DOSSIER: kết quả duyệt và hạn hồ sơ xanh (người bán). */
export const NOTIFICATION_TYPES = ['PAYMENT', 'ORDER', 'DELIVERY', 'PROMOTION', 'GREEN_COINS', 'GREEN_DOSSIER'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export class NotificationDto {
  @ApiProperty({ description: 'Khóa ổn định theo nguồn, ví dụ payment:12' })
  id!: string;

  @ApiProperty({ enum: NOTIFICATION_TYPES })
  type!: NotificationType;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  message!: string;

  @ApiProperty({ description: 'Đường dẫn trang cần mở trên giao diện khi bấm vào' })
  href!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty()
  unread!: boolean;
}

export class NotificationListDto {
  @ApiProperty({ type: [NotificationDto] })
  items!: NotificationDto[];

  @ApiProperty({ description: 'Số thông báo chưa đọc trong danh sách trả về' })
  unreadCount!: number;
}
