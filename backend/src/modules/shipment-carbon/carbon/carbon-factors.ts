import type { DistanceBand, ShippingMethod } from '../../../generated/prisma/client';

/**
 * Bộ hệ số Carbon Footprint — CÔNG KHAI và có phiên bản (ghi vào carbon_metric.factor_version).
 * Đổi bất kỳ số nào dưới đây → tăng CARBON_FACTOR_VERSION; snapshot cũ giữ nguyên số đã tính.
 *
 * Công thức cho mỗi đơn con:  E = W/1000 · D · EF_mode + EF_pack   (gram CO2e)
 *   W  — tổng khối lượng vận chuyển (gram, từ product.weight_grams; món chưa khai báo dùng DEFAULT_ITEM_WEIGHT_GRAMS)
 *   D  — quãng đường ước lượng theo cặp tỉnh gửi–nhận (cùng tỉnh / cùng vùng / khác vùng)
 *   EF_mode — g CO2e cho 1 kg hàng đi 1 km = phát thải xe (g/km) ÷ tải trọng bình quân một chuyến (kg)
 *   EF_pack — g CO2e cho một kiện bao bì (packaging_option.emission_g_co2e)
 *
 * Đây là ƯỚC LƯỢNG THAM KHẢO để so sánh tương đối giữa các lựa chọn giao hàng/bao bì, không phải kiểm kê
 * khí nhà kính. Nguồn và giả định: docs/report/HE_SO_CARBON.md.
 */
export const CARBON_FACTOR_VERSION = '2026.12-v1';

/** Tải trọng hàng bình quân của một chuyến giao bằng xe máy (giả định của nhóm), dùng phân bổ phát thải theo kg. */
export const ASSUMED_LOAD_KG = 20;

/** Khối lượng mặc định cho món chưa khai báo weight_grams (giả định), đánh dấu weight_estimated = true. */
export const DEFAULT_ITEM_WEIGHT_GRAMS = 500;

export interface ShippingFactor {
  label: string;
  /** Phát thải của phương tiện, g CO2e/km. */
  vehicleGramsPerKm: number;
  /** EF_mode = vehicleGramsPerKm / ASSUMED_LOAD_KG, g CO2e/(kg·km). */
  gramsPerKgKm: number;
  source: string;
}

/** Xe máy xăng ≈ 0,114 kg CO2e/km (UK DESNZ GHG Conversion Factors, "Motorbike – Average", các bản 2023–2025 0,1137–0,1155). */
const PETROL_MOTORBIKE_G_PER_KM = 114;
/** Xe máy điện: 0,025 kWh/km (giả định, gồm hao hụt sạc và chở hàng) × 681 g CO2e/kWh (lưới điện Việt Nam 2024). */
const E_MOTORBIKE_KWH_PER_KM = 0.025;
const VN_GRID_G_PER_KWH = 681;
const E_MOTORBIKE_G_PER_KM = Math.round(E_MOTORBIKE_KWH_PER_KM * VN_GRID_G_PER_KWH * 10) / 10; // 17,0

export const SHIPPING_FACTORS: Record<ShippingMethod, ShippingFactor> = {
  STANDARD: {
    label: 'Xe máy xăng (giao tiêu chuẩn)',
    vehicleGramsPerKm: PETROL_MOTORBIKE_G_PER_KM,
    gramsPerKgKm: PETROL_MOTORBIKE_G_PER_KM / ASSUMED_LOAD_KG,
    source: 'UK DESNZ GHG Conversion Factors — Passenger vehicles, Motorbike (Average)',
  },
  GREEN: {
    label: 'Xe máy điện (giao xanh)',
    vehicleGramsPerKm: E_MOTORBIKE_G_PER_KM,
    gramsPerKgKm: E_MOTORBIKE_G_PER_KM / ASSUMED_LOAD_KG,
    source:
      'Hệ số lưới điện Việt Nam 2024 ≈ 0,681 tCO2e/MWh (ĐH Bách khoa Hà Nội & Bộ NN-MT, VietnamNews) × 0,025 kWh/km (giả định)',
  },
};

/** Quãng đường đại diện cho từng nhóm cặp tỉnh (giả định minh họa; thay bằng API khoảng cách chỉ cần đổi estimateDistance). */
export const DISTANCE_BANDS: Record<DistanceBand, { km: number; label: string }> = {
  SAME_PROVINCE: { km: 20, label: 'Cùng tỉnh/thành' },
  SAME_REGION: { km: 150, label: 'Cùng vùng (Bắc/Trung/Nam)' },
  OTHER_REGION: { km: 1_000, label: 'Khác vùng' },
};

export type Region = 'NORTH' | 'CENTRAL' | 'SOUTH';

/**
 * 34 đơn vị hành chính cấp tỉnh từ 01/07/2025 (Nghị quyết 202/2025/QH15) → vùng. Tên tỉnh cũ (trước sáp nhập) được
 * ánh xạ về tỉnh mới để "Bình Dương" và "TP Hồ Chí Minh" được coi là cùng tỉnh.
 */
const PROVINCES: { name: string; region: Region; aliases?: string[] }[] = [
  // Miền Bắc
  { name: 'Hà Nội', region: 'NORTH', aliases: ['hn', 'ha noi city'] },
  { name: 'Hải Phòng', region: 'NORTH', aliases: ['Hải Dương'] },
  { name: 'Quảng Ninh', region: 'NORTH' },
  { name: 'Lạng Sơn', region: 'NORTH' },
  { name: 'Cao Bằng', region: 'NORTH' },
  { name: 'Lai Châu', region: 'NORTH' },
  { name: 'Điện Biên', region: 'NORTH' },
  { name: 'Sơn La', region: 'NORTH' },
  { name: 'Tuyên Quang', region: 'NORTH', aliases: ['Hà Giang'] },
  { name: 'Lào Cai', region: 'NORTH', aliases: ['Yên Bái'] },
  { name: 'Thái Nguyên', region: 'NORTH', aliases: ['Bắc Kạn', 'Bắc Cạn'] },
  { name: 'Phú Thọ', region: 'NORTH', aliases: ['Vĩnh Phúc', 'Hòa Bình', 'Hoà Bình'] },
  { name: 'Bắc Ninh', region: 'NORTH', aliases: ['Bắc Giang'] },
  { name: 'Hưng Yên', region: 'NORTH', aliases: ['Thái Bình'] },
  { name: 'Ninh Bình', region: 'NORTH', aliases: ['Hà Nam', 'Nam Định'] },
  // Miền Trung (gồm Bắc Trung Bộ, Duyên hải Nam Trung Bộ, Tây Nguyên)
  { name: 'Thanh Hóa', region: 'CENTRAL', aliases: ['Thanh Hoá'] },
  { name: 'Nghệ An', region: 'CENTRAL' },
  { name: 'Hà Tĩnh', region: 'CENTRAL' },
  { name: 'Quảng Trị', region: 'CENTRAL', aliases: ['Quảng Bình'] },
  { name: 'Huế', region: 'CENTRAL', aliases: ['Thừa Thiên Huế', 'Thừa Thiên - Huế'] },
  { name: 'Đà Nẵng', region: 'CENTRAL', aliases: ['Quảng Nam', 'dn'] },
  { name: 'Quảng Ngãi', region: 'CENTRAL', aliases: ['Kon Tum'] },
  { name: 'Gia Lai', region: 'CENTRAL', aliases: ['Bình Định'] },
  { name: 'Khánh Hòa', region: 'CENTRAL', aliases: ['Khánh Hoà', 'Ninh Thuận'] },
  { name: 'Đắk Lắk', region: 'CENTRAL', aliases: ['Đắc Lắk', 'Phú Yên'] },
  { name: 'Lâm Đồng', region: 'CENTRAL', aliases: ['Đắk Nông', 'Đắc Nông', 'Bình Thuận'] },
  // Miền Nam
  {
    name: 'Hồ Chí Minh',
    region: 'SOUTH',
    aliases: ['TP Hồ Chí Minh', 'hcm', 'tphcm', 'Sài Gòn', 'Bình Dương', 'Bà Rịa - Vũng Tàu', 'Bà Rịa Vũng Tàu', 'Vũng Tàu', 'brvt'],
  },
  { name: 'Đồng Nai', region: 'SOUTH', aliases: ['Bình Phước'] },
  { name: 'Tây Ninh', region: 'SOUTH', aliases: ['Long An'] },
  { name: 'Cần Thơ', region: 'SOUTH', aliases: ['Sóc Trăng', 'Hậu Giang'] },
  { name: 'Vĩnh Long', region: 'SOUTH', aliases: ['Bến Tre', 'Trà Vinh'] },
  { name: 'Đồng Tháp', region: 'SOUTH', aliases: ['Tiền Giang'] },
  { name: 'Cà Mau', region: 'SOUTH', aliases: ['Bạc Liêu'] },
  { name: 'An Giang', region: 'SOUTH', aliases: ['Kiên Giang'] },
];

/** Chuẩn hóa tên tỉnh: bỏ dấu, chữ thường, bỏ tiền tố "tỉnh/thành phố/tp", bỏ ký tự không phải chữ số. */
export function normalizeProvince(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/^\s*(tinh|thanh pho|tp\.?)\s+/, '')
    .replace(/[^a-z0-9]/g, '');
}

const PROVINCE_INDEX = new Map<string, { province: string; region: Region }>();
for (const entry of PROVINCES) {
  for (const key of [entry.name, ...(entry.aliases ?? [])]) {
    PROVINCE_INDEX.set(normalizeProvince(key), { province: entry.name, region: entry.region });
  }
}

/** Tra tỉnh (sau sáp nhập) và vùng; null khi không nhận ra tên. */
export function resolveProvince(value: string | null | undefined) {
  if (!value?.trim()) return null;
  return PROVINCE_INDEX.get(normalizeProvince(value)) ?? null;
}
