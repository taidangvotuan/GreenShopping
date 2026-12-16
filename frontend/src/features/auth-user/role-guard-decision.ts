import { isAxiosError } from 'axios';
import { hasAnyRole, type RoleName } from '../../shared/lib/route-permissions';

export type RoleGuardDecision = 'checking' | 'allow' | 'login' | 'home' | 'error';

export interface RoleGuardState {
  /** null: chưa đọc cookie (trước khi mount); false: không có token. */
  hasSession: boolean | null;
  /** Dữ liệu GET /auth/me đang có (có thể từ bộ nhớ đệm). */
  user: { roles: readonly string[] } | null;
  /** Đã đọc lại /auth/me cho trang hiện tại. */
  fresh: boolean;
  /** Lỗi của lần đọc /auth/me gần nhất. */
  error: unknown;
  allow: readonly RoleName[];
}

/**
 * Quyết định của RoleGuard (client) cho trang hiện tại. GS-12: chỉ từ chối theo vai trò sau khi đã đọc lại
 * /auth/me cho trang này; dữ liệu đệm cũ (vd. trước khi được cấp STAFF) không đẩy người dùng đi.
 * GS-13: chỉ phiên hết hạn (401) mới về đăng nhập; lỗi mạng / 5xx → 'error' để báo lỗi và cho thử lại tại chỗ,
 * tránh vòng lặp với middleware (cookie còn hợp lệ nên /login lại đưa người dùng về trang cũ).
 */
export function roleGuardDecision({ hasSession, user, fresh, error, allow }: RoleGuardState): RoleGuardDecision {
  if (hasSession === null) return 'checking';
  if (!hasSession || (isAxiosError(error) && error.response?.status === 401)) return 'login';
  if (user && hasAnyRole(user.roles, allow)) return 'allow';
  if (error) return 'error';
  if (!fresh || !user) return 'checking';
  return 'home';
}
