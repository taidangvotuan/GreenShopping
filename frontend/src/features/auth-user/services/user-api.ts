import { apiRequest } from '../../../shared/lib/api-client';
import type { AuthUser } from '../types';

export const userApi = {
  updateProfile: (fullName: string) => apiRequest<AuthUser>('patch', '/users/me', { fullName }),
};
