import type { DistanceBand, ShippingMethod } from '../../../generated/prisma/client';
import {
  CARBON_FACTOR_VERSION,
  DEFAULT_ITEM_WEIGHT_GRAMS,
  DISTANCE_BANDS,
  resolveProvince,
  SHIPPING_FACTORS,
} from './carbon-factors';

/**
 * CarbonCalculator — hàm THUẦN (không đọc CSDL) để kiểm thử độc lập; checkout dùng để báo giá CO2e theo thời gian
 * thực và chụp snapshot carbon_metric khi tạo đơn. Công thức và nguồn hệ số: carbon-factors.ts.
 */

export interface CarbonItem {
  weightGrams: number | null;
  quantity: number;
}

export interface PackagingFactor {
  code: string;
  emissionGrams: number;
}

/** Bao bì mặc định khi CSDL chưa có packaging_option (khớp dòng STANDARD_BOX trong migration). */
export const FALLBACK_PACKAGING: PackagingFactor = { code: 'STANDARD_BOX', emissionGrams: 170 };

export interface CarbonInput {
  items: CarbonItem[];
  shippingMethod: ShippingMethod;
  packaging: PackagingFactor;
  /** Bao bì mốc so sánh (bao bì mặc định). */
  baselinePackaging: PackagingFactor;
  originProvince: string | null | undefined;
  destinationProvince: string | null | undefined;
}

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
  /** Cùng đơn nhưng giao STANDARD với bao bì mặc định. */
  baselineGrams: number;
  /** baseline − total (≥ 0 với bộ hệ số hiện tại). */
  savedGrams: number;
  factorVersion: string;
}

/**
 * D theo cặp tỉnh gửi–nhận. Không nhận ra tỉnh (shop chưa khai báo, tên gõ tự do) → mức trung bình "cùng vùng",
 * không thổi phồng cũng không đánh giá thấp. Thay bằng API khoảng cách thật chỉ cần đổi hàm này.
 */
export function estimateDistance(
  originProvince: string | null | undefined,
  destinationProvince: string | null | undefined,
): { band: DistanceBand; km: number } {
  const origin = resolveProvince(originProvince);
  const destination = resolveProvince(destinationProvince);
  let band: DistanceBand = 'SAME_REGION';
  if (origin && destination) {
    if (origin.province === destination.province) band = 'SAME_PROVINCE';
    else if (origin.region !== destination.region) band = 'OTHER_REGION';
  }
  return { band, km: DISTANCE_BANDS[band].km };
}

/** W: tổng khối lượng; món chưa khai báo khối lượng dùng DEFAULT_ITEM_WEIGHT_GRAMS và đánh dấu ước lượng. */
export function shipmentWeight(items: readonly CarbonItem[]): { grams: number; estimated: boolean } {
  let grams = 0;
  let estimated = false;
  for (const item of items) {
    if (item.weightGrams === null) estimated = true;
    grams += (item.weightGrams ?? DEFAULT_ITEM_WEIGHT_GRAMS) * item.quantity;
  }
  return { grams, estimated };
}

/** W/1000 · D · EF_mode, làm tròn tới gram. */
export function shippingEmissionGrams(weightGrams: number, distanceKm: number, method: ShippingMethod) {
  return Math.round((weightGrams / 1000) * distanceKm * SHIPPING_FACTORS[method].gramsPerKgKm);
}

export function calculateCarbon(input: CarbonInput): CarbonEstimate {
  const weight = shipmentWeight(input.items);
  const distance = estimateDistance(input.originProvince, input.destinationProvince);
  const shippingGrams = shippingEmissionGrams(weight.grams, distance.km, input.shippingMethod);
  const packagingGrams = input.packaging.emissionGrams;
  const totalGrams = shippingGrams + packagingGrams;
  const baselineGrams =
    shippingEmissionGrams(weight.grams, distance.km, 'STANDARD') +
    input.baselinePackaging.emissionGrams;
  return {
    shippingMethod: input.shippingMethod,
    packagingCode: input.packaging.code,
    weightGrams: weight.grams,
    weightEstimated: weight.estimated,
    distanceBand: distance.band,
    distanceKm: distance.km,
    shippingGrams,
    packagingGrams,
    totalGrams,
    baselineGrams,
    savedGrams: baselineGrams - totalGrams,
    factorVersion: CARBON_FACTOR_VERSION,
  };
}
