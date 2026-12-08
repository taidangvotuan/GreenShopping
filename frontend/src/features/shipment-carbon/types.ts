import type { ShippingMethod } from '../cart-order/types';

export type DistanceBand = 'SAME_PROVINCE' | 'SAME_REGION' | 'OTHER_REGION';

/** Ước tính CO2e của một đơn con: E = W/1000 · D · EF_mode + EF_pack (khớp CarbonEstimate ở backend). */
export interface CarbonEstimate {
  shippingMethod: ShippingMethod;
  packagingCode: string;
  weightGrams: number;
  weightEstimated: boolean;
  distanceBand: DistanceBand;
  distanceKm: number;
  shippingGrams: number;
  packagingGrams: number;
  totalGrams: number;
  /** Cùng đơn nhưng giao tiêu chuẩn với bao bì mặc định. */
  baselineGrams: number;
  savedGrams: number;
  factorVersion: string;
}

export interface CarbonTotals {
  totalGrams: number;
  baselineGrams: number;
  savedGrams: number;
  factorVersion: string | null;
}
