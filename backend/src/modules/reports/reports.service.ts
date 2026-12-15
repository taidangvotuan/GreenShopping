import { Injectable } from '@nestjs/common';
import type { GreenPointTransactionType, ShippingMethod, SubOrderStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { todayInVietnam } from '../auth-user/auth/auth.constants';

export const REPORT_TIME_ZONE = 'Asia/Ho_Chi_Minh';
const DAY_MS = 86_400_000;

export interface ReportSubOrder {
  masterOrderId: string;
  createdAt: Date;
  status: SubOrderStatus;
  shippingMethod: ShippingMethod;
  ecoPackaging: boolean;
  grandTotal: number;
  carbon: { totalGrams: number; savedGrams: number; baselineGrams: number } | null;
}

export interface DailyPoint {
  date: string;
  orders: number;
  co2eGrams: number;
  savedGrams: number;
  greenSubOrders: number;
  subOrders: number;
}

/**
 * GS-08: khoảng duy nhất của báo cáo `days` ngày — từ 00:00 (giờ Việt Nam) của ngày đầu tiên đến `now`.
 * Dùng chung cho truy vấn đơn, điểm và các dòng theo ngày để mọi tổng khớp tổng các dòng.
 */
export function reportRange(days: number, now: Date) {
  const dates = Array.from({ length: days }, (_, index) =>
    todayInVietnam(new Date(now.getTime() - (days - 1 - index) * DAY_MS)),
  );
  return { dates, from: new Date(`${dates[0]}T00:00:00.000+07:00`), to: now };
}

const percent = (part: number, whole: number) => (whole ? Math.round((part * 1000) / whole) / 10 : 0);

/**
 * UC-14 — tổng hợp số liệu từ các đơn con HIỆU LỰC (đã thanh toán/xác nhận, chưa hủy) trong khoảng ngày.
 * Hàm thuần để kiểm thử. Ngày được gom theo giờ Việt Nam. CO2e chỉ tính đơn con có snapshot carbon_metric
 * (đơn tạo trước khi có tính năng không có snapshot → đếm riêng ở co2e.coveredSubOrders).
 */
export function summarizeReport(
  rows: readonly ReportSubOrder[],
  points: readonly { type: GreenPointTransactionType; points: number }[],
  days: number,
  now: Date,
) {
  const daily = new Map<string, DailyPoint & { orderIds: Set<string> }>();
  for (const date of reportRange(days, now).dates) {
    daily.set(date, { date, orders: 0, co2eGrams: 0, savedGrams: 0, greenSubOrders: 0, subOrders: 0, orderIds: new Set() });
  }

  const orderIds = new Set<string>();
  let subOrders = 0;
  let gmv = 0;
  let deliveredRevenue = 0;
  let green = 0;
  let eco = 0;
  let delivered = 0;
  const co2e = { totalGrams: 0, savedGrams: 0, baselineGrams: 0, coveredSubOrders: 0 };
  for (const row of rows) {
    const bucket = daily.get(todayInVietnam(row.createdAt));
    // GS-08: đơn ngoài khoảng báo cáo (trước 00:00 ngày đầu hoặc sau `now`) không được cộng vào tổng nào.
    if (!bucket || row.createdAt > now) continue;
    subOrders++;
    orderIds.add(row.masterOrderId);
    gmv += row.grandTotal;
    if (row.status === 'DELIVERED') {
      delivered++;
      deliveredRevenue += row.grandTotal;
    }
    if (row.shippingMethod === 'GREEN') green++;
    if (row.ecoPackaging) eco++;
    if (row.carbon) {
      co2e.totalGrams += row.carbon.totalGrams;
      co2e.savedGrams += row.carbon.savedGrams;
      co2e.baselineGrams += row.carbon.baselineGrams;
      co2e.coveredSubOrders++;
    }
    bucket.orderIds.add(row.masterOrderId);
    bucket.subOrders++;
    if (row.shippingMethod === 'GREEN') bucket.greenSubOrders++;
    bucket.co2eGrams += row.carbon?.totalGrams ?? 0;
    bucket.savedGrams += row.carbon?.savedGrams ?? 0;
  }

  const pointTotals: Record<GreenPointTransactionType, number> = {
    EARN: 0,
    SPEND: 0,
    REFUND: 0,
    REVOKE: 0,
    ADJUST: 0,
  };
  for (const entry of points) pointTotals[entry.type] += entry.points;

  return {
    period: {
      days,
      from: [...daily.keys()][0],
      to: [...daily.keys()].at(-1),
      timeZone: REPORT_TIME_ZONE,
    },
    orders: orderIds.size,
    subOrders,
    deliveredSubOrders: delivered,
    gmv,
    deliveredRevenue,
    co2e: {
      ...co2e,
      savedPercent: percent(co2e.savedGrams, co2e.baselineGrams),
    },
    greenShippingRate: percent(green, subOrders),
    ecoPackagingRate: percent(eco, subOrders),
    points: {
      issued: pointTotals.EARN,
      spent: Math.abs(pointTotals.SPEND),
      refunded: pointTotals.REFUND,
      revoked: Math.abs(pointTotals.REVOKE),
    },
    daily: [...daily.values()].map(({ orderIds: ids, ...point }) => ({ ...point, orders: ids.size })),
  };
}

@Injectable()
export class ReportsService {
  constructor(private readonly db: PrismaService) {}

  async overview(days: number, now = new Date()) {
    // GS-08: đơn, doanh thu, CO2e, điểm và dòng ngày cùng một khoảng.
    const { from, to } = reportRange(days, now);
    const [subOrders, points] = await Promise.all([
      this.db.subOrder.findMany({
        where: {
          status: { notIn: ['AWAITING_PAYMENT', 'CANCELLED'] },
          masterOrder: { createdAt: { gte: from, lte: to } },
        },
        select: {
          masterOrderId: true,
          status: true,
          shippingMethod: true,
          ecoPackaging: true,
          grandTotal: true,
          masterOrder: { select: { createdAt: true } },
          carbonMetric: { select: { totalGrams: true, savedGrams: true, baselineGrams: true } },
        },
      }),
      this.db.greenPointTransaction.findMany({
        where: { createdAt: { gte: from, lte: to }, type: { in: ['EARN', 'SPEND', 'REFUND', 'REVOKE'] } },
        select: { type: true, points: true },
      }),
    ]);
    return summarizeReport(
      subOrders.map((row) => ({
        masterOrderId: row.masterOrderId,
        createdAt: row.masterOrder.createdAt,
        status: row.status,
        shippingMethod: row.shippingMethod,
        ecoPackaging: row.ecoPackaging,
        grandTotal: Number(row.grandTotal),
        carbon: row.carbonMetric,
      })),
      points,
      days,
      now,
    );
  }
}
