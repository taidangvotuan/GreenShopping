import type { ReactNode } from 'react';
import { LogoutButton, RouteRoleGuard } from '../../../features/auth-user';
import { NotificationBell } from '../../../features/notifications/components/notification-bell';
import { AdminSidebar } from '../../../shared/components/layout/admin-sidebar';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    // Quyền theo PROTECTED_ROUTES: /admin/** cho ADMIN, STAFF; /admin/payments, /admin/promotions chỉ ADMIN
    <RouteRoleGuard>
      <div className="flex min-h-screen flex-col bg-[#f6f7f8]">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-primary-100 bg-white px-4 py-3 sm:px-6">
          <span className="font-semibold text-primary-800">Green Shopping · Quản trị</span>
          <div className="flex items-center gap-2">
            <NotificationBell />
            <LogoutButton />
          </div>
        </header>
        <div className="flex flex-1 flex-col lg:flex-row">
          <AdminSidebar />
          <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
        </div>
      </div>
    </RouteRoleGuard>
  );
}
