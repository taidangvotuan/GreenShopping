import { apiRequest } from '../../../shared/lib/api-client';
import type { DeliveryAddress, SavedAddress } from '../../cart-order/types';

export type AddressInput = DeliveryAddress & { isDefault?: boolean };

export const addressKey = ['shopping', 'addresses'] as const;
export const addressApi = {
  list: () => apiRequest<SavedAddress[]>('get', '/addresses'),
  create: (input: AddressInput) => apiRequest<SavedAddress>('post', '/addresses', input),
  update: (id: string, input: Partial<AddressInput>) => apiRequest<SavedAddress>('patch', `/addresses/${id}`, input),
  setDefault: (id: string) => apiRequest<SavedAddress>('patch', `/addresses/${id}/default`),
  remove: (id: string) => apiRequest<{ id: string; deleted: true }>('delete', `/addresses/${id}`),
};
