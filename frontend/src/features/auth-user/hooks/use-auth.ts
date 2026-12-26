'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { getApiErrorMessage } from '../../../shared/lib/api-client';
import { getPostLoginRedirect, LOGIN_PATH, withRedirect } from '../../../shared/lib/route-permissions';
import { tokenStorage } from '../../../shared/lib/token-storage';
import { authApi } from '../services/auth-api';
import type { LoginPayload, RegisterPayload, VerifyRegistrationPayload } from '../types';
import { currentUserQueryKey } from './use-current-user';

/** Đăng nhập → lưu cookie → điều hướng theo role (ADMIN > STAFF > SELLER > CUSTOMER). */
export function useLogin(redirect?: string | null) {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: LoginPayload) => authApi.login(payload),
    onSuccess: ({ access_token, user }) => {
      tokenStorage.setSession(access_token, user.roles);
      queryClient.setQueryData(currentUserQueryKey, user);
      toast.success(`Xin chào, ${user.fullName}!`);
      router.replace(getPostLoginRedirect(user.roles, redirect));
      router.refresh();
    },
  });
}

/** Đăng ký bước 1: gửi thông tin → backend gửi mã xác thực tới email, chưa tạo tài khoản. */
export function useRegister() {
  return useMutation({ mutationFn: (payload: RegisterPayload) => authApi.register(payload) });
}

export function useResendRegistrationCode() {
  return useMutation({
    mutationFn: (registrationId: string) => authApi.resendRegistrationCode(registrationId),
    onSuccess: ({ email }) => toast.success(`Đã gửi mã mới tới ${email}`),
  });
}

/** Đăng ký bước 2: đúng mã → chuyển sang trang đăng nhập, giữ trang cần quay lại (GS-15). */
export function useVerifyRegistration(redirect?: string | null) {
  const router = useRouter();

  return useMutation({
    mutationFn: (payload: VerifyRegistrationPayload) => authApi.verifyRegistration(payload),
    onSuccess: (user) => {
      toast.success('Đăng ký thành công! Vui lòng đăng nhập để tiếp tục.');
      router.replace(withRedirect(LOGIN_PATH, redirect, { registered: user.email }));
    },
  });
}

/** Đăng xuất: ghi nhật ký phía server (nếu được), luôn xóa phiên phía client. */
export function useLogout() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      try {
        await authApi.logout();
      } catch {
        /* token đã hết hạn vẫn cho đăng xuất phía client */
      }
    },
    onSettled: () => {
      tokenStorage.clear();
      queryClient.clear();
      toast.success('Đã đăng xuất');
      router.replace(LOGIN_PATH);
      router.refresh();
    },
  });
}

export { getApiErrorMessage };
