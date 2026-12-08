import {
  calculateCarbon,
  estimateDistance,
  shipmentWeight,
  shippingEmissionGrams,
} from '../../src/modules/shipment-carbon/carbon/carbon-calculator.service';
import {
  CARBON_FACTOR_VERSION,
  DEFAULT_ITEM_WEIGHT_GRAMS,
  normalizeProvince,
  resolveProvince,
  SHIPPING_FACTORS,
} from '../../src/modules/shipment-carbon/carbon/carbon-factors';

const standardBox = { code: 'STANDARD_BOX', emissionGrams: 170 };
const recycled = { code: 'RECYCLED_PAPER', emissionGrams: 70 };

describe('Hệ số carbon công khai', () => {
  it('xe máy điện phát thải thấp hơn xe máy xăng trên mỗi kg·km', () => {
    expect(SHIPPING_FACTORS.GREEN.gramsPerKgKm).toBeLessThan(SHIPPING_FACTORS.STANDARD.gramsPerKgKm);
    expect(SHIPPING_FACTORS.STANDARD.gramsPerKgKm).toBeCloseTo(5.7);
    expect(SHIPPING_FACTORS.GREEN.gramsPerKgKm).toBeCloseTo(0.85);
  });

  it('chuẩn hóa tên tỉnh: bỏ dấu, bỏ tiền tố "TP"/"Tỉnh", nhận tên cũ trước sáp nhập 2025', () => {
    expect(normalizeProvince('TP. Hồ Chí Minh')).toBe('hochiminh');
    expect(normalizeProvince('Thành phố Đà Nẵng')).toBe('danang');
    expect(resolveProvince('Tỉnh Bình Dương')).toEqual({ province: 'Hồ Chí Minh', region: 'SOUTH' });
    expect(resolveProvince('Thừa Thiên Huế')).toEqual({ province: 'Huế', region: 'CENTRAL' });
    expect(resolveProvince('Atlantis')).toBeNull();
  });
});

describe('estimateDistance — D theo cặp tỉnh gửi–nhận', () => {
  it.each([
    ['TP Hồ Chí Minh', 'Hồ Chí Minh', 'SAME_PROVINCE', 20],
    ['Bình Dương', 'TP. HCM', 'SAME_PROVINCE', 20],
    ['Hà Nội', 'Bắc Ninh', 'SAME_REGION', 150],
    ['Hà Nội', 'Cần Thơ', 'OTHER_REGION', 1_000],
    [null, 'Hà Nội', 'SAME_REGION', 150],
    ['Đà Nẵng', 'tỉnh không rõ', 'SAME_REGION', 150],
  ])('%s → %s: %s (%i km)', (origin, destination, band, km) => {
    expect(estimateDistance(origin, destination)).toEqual({ band, km });
  });
});

describe('calculateCarbon — E = W/1000 · D · EF_mode + EF_pack', () => {
  const items = [{ weightGrams: 400, quantity: 2 }, { weightGrams: 120, quantity: 1 }];

  it('ca 1: giao tiêu chuẩn + bao bì mặc định = mốc so sánh, tiết kiệm 0', () => {
    const result = calculateCarbon({
      items,
      shippingMethod: 'STANDARD',
      packaging: standardBox,
      baselinePackaging: standardBox,
      originProvince: 'Hồ Chí Minh',
      destinationProvince: 'Hồ Chí Minh',
    });
    // W = 920 g, D = 20 km → 0,92 · 20 · 5,7 = 104,88 ≈ 105 g; + 170 g bao bì
    expect(result).toEqual({
      shippingMethod: 'STANDARD',
      packagingCode: 'STANDARD_BOX',
      weightGrams: 920,
      weightEstimated: false,
      distanceBand: 'SAME_PROVINCE',
      distanceKm: 20,
      shippingGrams: 105,
      packagingGrams: 170,
      totalGrams: 275,
      baselineGrams: 275,
      savedGrams: 0,
      factorVersion: CARBON_FACTOR_VERSION,
    });
  });

  it('ca 2: giao xanh + bao bì tái chế giảm CO2e so với mốc', () => {
    const result = calculateCarbon({
      items,
      shippingMethod: 'GREEN',
      packaging: recycled,
      baselinePackaging: standardBox,
      originProvince: 'Hồ Chí Minh',
      destinationProvince: 'Hồ Chí Minh',
    });
    // 0,92 · 20 · 0,85 = 15,64 ≈ 16 g; + 70 g bao bì
    expect(result).toMatchObject({ shippingGrams: 16, packagingGrams: 70, totalGrams: 86, savedGrams: 189 });
  });

  it('ca 3: món chưa khai báo khối lượng dùng khối lượng mặc định và đánh dấu ước lượng', () => {
    expect(shipmentWeight([{ weightGrams: null, quantity: 2 }, { weightGrams: 100, quantity: 1 }])).toEqual({
      grams: 2 * DEFAULT_ITEM_WEIGHT_GRAMS + 100,
      estimated: true,
    });
  });

  it('ca 4: càng xa càng phát thải nhiều (giữ đúng thứ tự gần < xa)', () => {
    const near = shippingEmissionGrams(1_000, 20, 'STANDARD');
    const region = shippingEmissionGrams(1_000, 150, 'STANDARD');
    const far = shippingEmissionGrams(1_000, 1_000, 'STANDARD');
    expect(near).toBeLessThan(region);
    expect(region).toBeLessThan(far);
    expect(far).toBe(5_700);
  });

  it('ca 5: luôn có total = shipping + packaging và saved = baseline − total', () => {
    for (const shippingMethod of ['STANDARD', 'GREEN'] as const) {
      for (const packaging of [standardBox, recycled]) {
        const result = calculateCarbon({
          items: [{ weightGrams: 1_800, quantity: 1 }],
          shippingMethod,
          packaging,
          baselinePackaging: standardBox,
          originProvince: 'Hà Nội',
          destinationProvince: 'Cần Thơ',
        });
        expect(result.totalGrams).toBe(result.shippingGrams + result.packagingGrams);
        expect(result.savedGrams).toBe(result.baselineGrams - result.totalGrams);
        expect(result.savedGrams).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
