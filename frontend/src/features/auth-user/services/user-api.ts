import { apiRequest } from '../../../shared/lib/api-client';
import type { AuthUser, ManagedUser, ReferralOverview, RoleName, UserStatus } from '../types';

type AccountStatus = Extract<UserStatus, 'ACTIVE' | 'LOCKED'>;

export const usersKey = ['admin', 'users'] as const;

export const userApi = {
  referrals: (page: number) => apiRequest<ReferralOverview>('get', `/users/me/referrals?page=${page}`),
  updateProfile: (fullName: string) => apiRequest<AuthUser>('patch', '/users/me', { fullName }),
  /** UC-03: đổi mật khẩu của tài khoản đang đăng nhập. */
  changePassword: (input: { currentPassword: string; newPassword: string; confirmPassword: string }) =>
    apiRequest<{ changed: true }>('patch', '/users/me/password', input),
  /** UC-13: danh sách tài khoản cho ADMIN/STAFF (không có password_hash). */
  list: (page: number, keyword: string) =>
    apiRequest<{
      items: ManagedUser[];
      meta: { page: number; limit: number; total: number; totalPages: number };
    }>('get', `/users?page=${page}&limit=20${keyword ? `&keyword=${encodeURIComponent(keyword)}` : ''}`),
  /** UC-13: ADMIN đặt vai trò (thay toàn bộ vai trò hiện có, ghi audit log ROLE_CHANGE). */
  assignRole: (userId: string, role: RoleName) =>
    apiRequest<{ userId: string; previousRoles: string[]; roles: string[]; changed: boolean }>(
      'patch',
      `/users/${userId}/roles`,
      { role },
    ),
  setStatus: (userId: string, status: AccountStatus, reason: string) =>
    apiRequest<{ userId: string; previousStatus: UserStatus; status: AccountStatus; changed: boolean }>(
      'patch',
      `/users/${userId}/status`,
      { status, reason },
    ),
};
