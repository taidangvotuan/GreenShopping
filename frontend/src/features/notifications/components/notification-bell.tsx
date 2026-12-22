'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { ShopIcon } from '../../../shared/components/ui/shop-icon';
import { dateTime } from '../../cart-order/components/checkout-summary';
import {
  notificationApi,
  notificationsKey,
  type AppNotification,
  type NotificationList,
} from '../services/notification-api';

const typeLabels: Record<AppNotification['type'], string> = {
  PAYMENT: 'Giao dịch',
  ORDER: 'Đơn hàng',
  DELIVERY: 'Giao hàng',
  PROMOTION: 'Khuyến mãi',
  GREEN_COINS: 'Green Coins',
  GREEN_DOSSIER: 'Hồ sơ xanh',
};

export function NotificationBell() {
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const query = useQuery({
    queryKey: notificationsKey,
    queryFn: notificationApi.list,
    refetchInterval: 30_000,
  });
  const markSeen = useMutation({
    mutationFn: notificationApi.markSeen,
    // Tắt số đếm ngay, vẫn giữ nền "mới" của từng dòng để khách nhận ra tin vừa đến; lần tải sau sẽ bỏ.
    onSuccess: () =>
      cache.setQueryData<NotificationList>(notificationsKey, (list) => list && { ...list, unreadCount: 0 }),
  });
  const items = query.data?.items ?? [];
  const unread = query.data?.unreadCount ?? 0;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function toggle() {
    if (!open && unread > 0 && items[0]) markSeen.mutate(items[0].createdAt);
    setOpen(!open);
  }

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="notification-panel"
        aria-label={unread > 0 ? `Thông báo (${unread} chưa đọc)` : 'Thông báo'}
        className="relative flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-primary-50"
      >
        <ShopIcon name="bell" />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-700 px-1 text-xs font-semibold leading-none text-white"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <section
          id="notification-panel"
          aria-label="Thông báo"
          className="fixed inset-x-4 top-32 z-50 max-h-[70vh] overflow-y-auto rounded-xl border border-gray-200 bg-white text-left shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
        >
          <h2 className="border-b border-gray-200 px-4 py-3 text-base font-semibold">Thông báo</h2>
          {query.isPending && <p role="status" className="p-4 text-gray-600">Đang tải thông báo…</p>}
          {query.isError && <div className="p-4"><ErrorMessage error={query.error} /></div>}
          {query.isSuccess && !items.length && (
            <p className="p-4 text-gray-600">Chưa có thông báo nào trong 30 ngày qua.</p>
          )}
          <ul className="divide-y divide-gray-100">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`block px-4 py-3 hover:bg-gray-50 ${item.unread ? 'bg-primary-50' : ''}`}
                >
                  <span className="flex justify-between gap-3 text-xs text-gray-600">
                    <span>
                      {typeLabels[item.type]}
                      {item.unread && <strong className="text-primary-900"> · Mới</strong>}
                    </span>
                    <time dateTime={item.createdAt}>{dateTime(item.createdAt)}</time>
                  </span>
                  <span className="mt-1 block font-semibold text-gray-900">{item.title}</span>
                  <span className="block break-words text-gray-700">{item.message}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
