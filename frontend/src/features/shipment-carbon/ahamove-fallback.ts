import type { ShipmentEvent, ShipmentStatus, ShipmentTracking } from '../cart-order/types';

// Khớp AHAMOVE_FALLBACK_AFTER_MS và AHAMOVE_FALLBACK_STATUSES ở backend (shipments.service.ts).
const fallbackAfterMs = 60 * 60 * 1000;
const fallbackStatuses: ShipmentStatus[] = [
  'READY',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED',
];

interface FallbackCandidate {
  status: ShipmentStatus;
  shipment: Pick<ShipmentTracking, 'provider' | 'dispatchStatus' | 'createdAt' | 'providerStatusAt'> | null;
  history: Pick<ShipmentEvent, 'createdAt'>[];
}

/** Lối thoát khi vận đơn Ahamove bị kẹt: giao thất bại, tạo vận đơn lỗi, hoặc không có cập nhật mới quá 1 giờ. */
export function ahamoveFallbackOpen(order: FallbackCandidate, observedAt: number) {
  const tracking = order.shipment;
  if (tracking?.provider !== 'AHAMOVE_STAGING' || !fallbackStatuses.includes(order.status)) return false;
  // GS-07: tính cả tin mới nhất của hãng không đổi trạng thái nội bộ (vd. ACCEPTED khi đang READY).
  const lastProgressAt = Math.max(
    Date.parse(order.history.at(-1)?.createdAt ?? tracking.createdAt),
    tracking.providerStatusAt ? Date.parse(tracking.providerStatusAt) : 0,
  );
  return (
    order.status === 'DELIVERY_FAILED' ||
    tracking.dispatchStatus === 'FAILED' ||
    observedAt - lastProgressAt >= fallbackAfterMs
  );
}
