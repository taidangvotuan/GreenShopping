import { apiRequest } from '../../../shared/lib/api-client';

export interface AppNotification {
  id: string;
  type: 'PAYMENT' | 'ORDER' | 'DELIVERY' | 'PROMOTION' | 'GREEN_COINS' | 'GREEN_DOSSIER';
  title: string;
  message: string;
  href: string;
  createdAt: string;
  unread: boolean;
}

export interface NotificationList {
  items: AppNotification[];
  unreadCount: number;
}

export const notificationsKey = ['notifications'] as const;

export const notificationApi = {
  list: () => apiRequest<NotificationList>('get', '/notifications'),
  markSeen: (until: string) => apiRequest<{ seen: boolean }>('post', '/notifications/seen', { until }),
};
