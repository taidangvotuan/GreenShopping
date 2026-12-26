import type { RoleName } from '../../shared/lib/route-permissions';

export type { RoleName };
export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'LOCKED' | 'PENDING';

/** Khớp AuthUserDto của backend (không bao giờ có password_hash). */
export interface AuthUser {
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  /** GS-14: ngày sinh khai lúc đăng ký (YYYY-MM-DD); tài khoản không có ngày sinh → null. */
  dateOfBirth: string | null;
  status: UserStatus;
  roles: RoleName[];
  permissions: string[];
  createdAt: string;
}

/** Dòng trong GET /users (UC-13). */
export interface ManagedUser {
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  status: UserStatus;
  createdAt: string;
  roles: RoleName[];
}

export interface LoginResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: string;
  user: AuthUser;
}

/**
 * Body gửi lên POST /auth/register (backend kiểm tra lại toàn bộ, kể cả confirmPassword).
 * Không có `role`: tài khoản đăng ký công khai luôn là CUSTOMER; backend từ chối (400) nếu gửi kèm role.
 */
export interface RegisterPayload {
  fullName: string;
  dateOfBirth: string;
  phone: string;
  address: string;
  email: string;
  referralCode?: string;
  password: string;
  confirmPassword: string;
}

/** Đăng ký đang chờ nhập mã xác thực email (chưa có tài khoản). */
export interface PendingRegistration {
  registrationId: string;
  email: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface VerifyRegistrationPayload {
  registrationId: string;
  code: string;
}

export interface ReferralOverview {
  referralCode: string;
  qualifiedCount: number;
  items: {
    id: string;
    inviteeName: string;
    status: 'PENDING' | 'QUALIFIED';
    createdAt: string;
    qualifiedAt: string | null;
  }[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface LoginPayload {
  identifier: string;
  password: string;
}
