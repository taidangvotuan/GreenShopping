'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import {
  buildLoginUrl,
  findProtectedRoute,
  getHomeForRoles,
  type RoleName,
} from '../../../shared/lib/route-permissions';
import { useCurrentUser } from '../hooks/use-current-user';
import { roleGuardDecision } from '../role-guard-decision';

interface RoleGuardProps {
  /** Role được phép; bỏ trống = chỉ cần đăng nhập. */
  allow?: RoleName[];
  children: ReactNode;
  fallback?: ReactNode;
}

/**
 * Lớp bảo vệ phía client (bổ sung cho middleware.ts): dùng roles lấy từ GET /auth/me
 * — dữ liệu đã được backend xác minh, không tin cookie.
 * GS-12: middleware không xét vai trò nữa; mỗi lần mở trang được bảo vệ, guard đọc lại /auth/me rồi mới từ chối,
 * nên vai trò vừa cấp / vừa thu hồi có hiệu lực trên web mà không cần đăng xuất.
 */
export function RoleGuard({ allow = [], children, fallback = null }: RoleGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, hasToken, error, refetch } = useCurrentUser();
  const [verifiedPath, setVerifiedPath] = useState<string | null>(null);

  useEffect(() => {
    if (!hasToken) return;
    let active = true;
    void refetch({ cancelRefetch: false }).finally(() => {
      if (active) setVerifiedPath(pathname);
    });
    return () => {
      active = false;
    };
  }, [hasToken, pathname, refetch]);

  const decision = roleGuardDecision({
    hasSession: hasToken,
    user,
    fresh: verifiedPath === pathname,
    error,
    allow,
  });

  useEffect(() => {
    if (decision === 'login') router.replace(buildLoginUrl(pathname));
    else if (decision === 'home' && user) router.replace(getHomeForRoles(user.roles));
  }, [decision, user, router, pathname]);

  if (decision !== 'allow') {
    return (
      fallback ?? (
        <div className="flex min-h-[40vh] items-center justify-center text-sm text-gray-500">
          Đang kiểm tra quyền truy cập…
        </div>
      )
    );
  }
  return <>{children}</>;
}

/** GS-12: áp quy tắc PROTECTED_ROUTES cho trang hiện tại; route công khai hiển thị thẳng. */
export function RouteRoleGuard({ children }: { children: ReactNode }) {
  const rule = findProtectedRoute(usePathname());
  return rule ? <RoleGuard allow={rule.roles}>{children}</RoleGuard> : <>{children}</>;
}
