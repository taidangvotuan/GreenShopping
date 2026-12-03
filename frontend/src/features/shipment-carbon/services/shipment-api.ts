import { apiRequest } from '../../../shared/lib/api-client';
import type {
  ManagedShipment,
  PageResult,
  ShipmentEventSource,
  ShipmentProvider,
  ShipmentStatus,
} from '../../cart-order/types';

export const shipmentApi = {
  manage: (page: number, status: ShipmentStatus | '') =>
    apiRequest<PageResult<ManagedShipment> & { carrierMode: ShipmentProvider }>(
      'get',
      `/shipments?page=${page}${status ? `&status=${status}` : ''}`,
    ),
  update: (
    id: string,
    expectedStatus: ShipmentStatus,
    status: ShipmentStatus,
    source: Exclude<ShipmentEventSource, 'AHAMOVE'>,
    note: string,
  ) =>
    apiRequest<ManagedShipment>('patch', `/shipments/${id}/status`, {
      expectedStatus,
      status,
      source,
      note,
    }),
  dispatch: (id: string) => apiRequest<ManagedShipment>('post', `/shipments/${id}/dispatch`),
};
