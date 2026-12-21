import { apiRequest } from '../../../shared/lib/api-client';
import type {
  ManagedShipment,
  PageResult,
  ShipmentProvider,
  ShipmentStatus,
} from '../../cart-order/types';

export const shipmentApi = {
  manage: (page: number, status: ShipmentStatus | '', search: string) =>
    apiRequest<PageResult<ManagedShipment> & { carrierMode: ShipmentProvider }>(
      'get',
      `/shipments?${new URLSearchParams({ page: String(page), ...(status && { status }), ...(search && { search }) })}`,
    ),
  update: (
    id: string,
    expectedStatus: ShipmentStatus,
    status: ShipmentStatus,
    // Nguồn mốc giao hàng do server suy ra; client chỉ báo đây có phải cập nhật ngoại lệ hay không.
    override: boolean,
    note: string,
  ) =>
    apiRequest<ManagedShipment>('patch', `/shipments/${id}/status`, {
      expectedStatus,
      status,
      override,
      note,
    }),
  dispatch: (id: string) => apiRequest<ManagedShipment>('post', `/shipments/${id}/dispatch`),
  fallbackToSimulation: (id: string, note: string) =>
    apiRequest<ManagedShipment>('post', `/shipments/${id}/fallback-simulation`, { note }),
};
