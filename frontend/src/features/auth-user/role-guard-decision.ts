import { hasAnyRole, type RoleName } from '../../shared/lib/route-permissions';

export type RoleGuardDecision = 'checking' | 'allow' | 'login' | 'home';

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
 */
export function roleGuardDecision({ hasSession, user, fresh, error, allow }: RoleGuardState): RoleGuardDecision {
  if (hasSession === null) return 'checking';
  if (!hasSession || error) return 'login';
  if (user && hasAnyRole(user.roles, allow)) return 'allow';
  if (!fresh || !user) return 'checking';
  return 'home';
}
