import { apiRequest } from '../../../shared/lib/api-client';
import type {
  ManagedShipment,
  PageResult,
  ShipmentEventSource,
  ShipmentStatus,
} from '../../cart-order/types';

export const shipmentApi = {
  manage: (page: number, status: ShipmentStatus | '') =>
    apiRequest<PageResult<ManagedShipment>>(
      'get',
      `/shipments?page=${page}${status ? `&status=${status}` : ''}`,
    ),
  update: (
    id: string,
    expectedStatus: ShipmentStatus,
    status: ShipmentStatus,
    source: ShipmentEventSource,
    note: string,
  ) =>
    apiRequest<ManagedShipment>('patch', `/shipments/${id}/status`, {
      expectedStatus,
      status,
      source,
      note,
    }),
};
