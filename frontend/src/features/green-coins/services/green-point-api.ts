import { apiRequest } from '../../../shared/lib/api-client';

export const greenPointApi = {
  balance: () => apiRequest<{ balance: string }>('get', '/users/me/green-coins'),
};
