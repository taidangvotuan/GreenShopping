import { Injectable } from '@nestjs/common';
import type { GreenPointTransactionType, ShippingMethod, SubOrderStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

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

const dayKey = new Intl.DateTimeFormat('en-CA', {
  timeZone: REPORT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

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
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = dayKey.format(new Date(now.getTime() - offset * DAY_MS));
    daily.set(date, { date, orders: 0, co2eGrams: 0, savedGrams: 0, greenSubOrders: 0, subOrders: 0, orderIds: new Set() });
  }

  const orderIds = new Set<string>();
  let gmv = 0;
  let deliveredRevenue = 0;
  let green = 0;
  let eco = 0;
  let delivered = 0;
  const co2e = { totalGrams: 0, savedGrams: 0, baselineGrams: 0, coveredSubOrders: 0 };
  for (const row of rows) {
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
    const bucket = daily.get(dayKey.format(row.createdAt));
    if (bucket) {
      bucket.orderIds.add(row.masterOrderId);
      bucket.subOrders++;
      if (row.shippingMethod === 'GREEN') bucket.greenSubOrders++;
      bucket.co2eGrams += row.carbon?.totalGrams ?? 0;
      bucket.savedGrams += row.carbon?.savedGrams ?? 0;
    }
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
    subOrders: rows.length,
    deliveredSubOrders: delivered,
    gmv,
    deliveredRevenue,
    co2e: {
      ...co2e,
      savedPercent: percent(co2e.savedGrams, co2e.baselineGrams),
    },
    greenShippingRate: percent(green, rows.length),
    ecoPackagingRate: percent(eco, rows.length),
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
    const from = new Date(now.getTime() - days * DAY_MS);
    const [subOrders, points] = await Promise.all([
      this.db.subOrder.findMany({
        where: {
          status: { notIn: ['AWAITING_PAYMENT', 'CANCELLED'] },
          masterOrder: { createdAt: { gte: from } },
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
        where: { createdAt: { gte: from }, type: { in: ['EARN', 'SPEND', 'REFUND', 'REVOKE'] } },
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
