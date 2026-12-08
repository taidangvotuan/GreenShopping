/** GET /reports/overview — UC-14 (khớp summarizeReport ở backend). */
export interface DailyPoint {
  date: string;
  orders: number;
  co2eGrams: number;
  savedGrams: number;
  greenSubOrders: number;
  subOrders: number;
}

export interface ReportOverview {
  period: { days: number; from: string; to: string; timeZone: string };
  orders: number;
  subOrders: number;
  deliveredSubOrders: number;
  gmv: number;
  deliveredRevenue: number;
  co2e: {
    totalGrams: number;
    savedGrams: number;
    baselineGrams: number;
    coveredSubOrders: number;
    savedPercent: number;
  };
  greenShippingRate: number;
  ecoPackagingRate: number;
  points: { issued: number; spent: number; refunded: number; revoked: number };
  daily: DailyPoint[];
}
