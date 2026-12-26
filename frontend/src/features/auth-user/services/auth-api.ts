import { apiRequest } from '../../../shared/lib/api-client';
import type {
  AuthUser,
  LoginPayload,
  LoginResponse,
  PendingRegistration,
  RegisterPayload,
  VerifyRegistrationPayload,
} from '../types';

export const authApi = {
  register: (payload: RegisterPayload) =>
    apiRequest<PendingRegistration>('post', '/auth/register', payload),

  verifyRegistration: (payload: VerifyRegistrationPayload) =>
    apiRequest<AuthUser>('post', '/auth/register/verify', payload),

  resendRegistrationCode: (registrationId: string) =>
    apiRequest<PendingRegistration>('post', '/auth/register/resend', { registrationId }),

  login: (payload: LoginPayload) => apiRequest<LoginResponse>('post', '/auth/login', payload),

  logout: () => apiRequest<{ loggedOut: boolean }>('post', '/auth/logout'),

  me: () => apiRequest<AuthUser>('get', '/auth/me'),
};
