import { apiRequest } from '../../../shared/lib/api-client';
import type { DistanceBand } from '../types';

export interface CarbonFactors {
  version: string;
  formula: string;
  assumedLoadKg: number;
  defaultItemWeightGrams: number;
  shippingModes: {
    method: 'STANDARD' | 'GREEN';
    label: string;
    vehicleGramsPerKm: number;
    gramsPerKgKm: number;
    source: string;
  }[];
  distanceBands: { band: DistanceBand; km: number; label: string }[];
  packaging: {
    code: string;
    name: string;
    description: string | null;
    emissionGrams: number;
    isEco: boolean;
    isDefault: boolean;
    isActive: boolean;
  }[];
}

export const carbonApi = {
  factors: () => apiRequest<CarbonFactors>('get', '/carbon/factors'),
};
