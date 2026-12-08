import { apiRequest } from '../../../shared/lib/api-client';
import type { PackagingOption } from '../types';

export const packagingKey = ['shopping', 'packaging-options'] as const;
export const packagingApi = {
  list: () => apiRequest<PackagingOption[]>('get', '/packaging-options'),
};
