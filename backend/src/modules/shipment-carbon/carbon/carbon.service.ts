import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  ASSUMED_LOAD_KG,
  CARBON_FACTOR_VERSION,
  DEFAULT_ITEM_WEIGHT_GRAMS,
  DISTANCE_BANDS,
  SHIPPING_FACTORS,
} from './carbon-factors';

/** Công khai bộ hệ số Carbon Footprint đang dùng (trả lời phản biện "công thức và hệ số lấy ở đâu"). */
@Injectable()
export class CarbonService {
  constructor(private readonly db: PrismaService) {}

  async factors() {
    const packaging = await this.db.packagingOption.findMany({
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      select: { code: true, name: true, description: true, emissionGrams: true, isEco: true, isDefault: true, isActive: true },
    });
    return {
      version: CARBON_FACTOR_VERSION,
      formula: 'E = W/1000 · D · EF_mode + EF_pack (gram CO2e)',
      assumedLoadKg: ASSUMED_LOAD_KG,
      defaultItemWeightGrams: DEFAULT_ITEM_WEIGHT_GRAMS,
      shippingModes: Object.entries(SHIPPING_FACTORS).map(([method, factor]) => ({ method, ...factor })),
      distanceBands: Object.entries(DISTANCE_BANDS).map(([band, value]) => ({ band, ...value })),
      packaging,
    };
  }
}
