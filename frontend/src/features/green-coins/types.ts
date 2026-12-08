export type GreenPointTransactionType = 'EARN' | 'SPEND' | 'REFUND' | 'REVOKE' | 'ADJUST';

export interface GreenPointTransaction {
  id: string;
  type: GreenPointTransactionType;
  /** Có dấu: dương = cộng, âm = trừ. */
  points: number;
  balanceAfter: string;
  note: string | null;
  createdAt: string;
  masterOrderId: string | null;
  subOrderId: string | null;
  subOrder: { shopName: string } | null;
  rule: { version: number } | null;
}

export interface GreenPointHistory {
  balance: string;
  totals: Record<GreenPointTransactionType, number>;
  items: GreenPointTransaction[];
  total: number;
  page: number;
  pageSize: number;
}

export interface GreenPointRule {
  id: string | null;
  version: number | null;
  vndPerPoint: number;
  greenMultiplierPct: number;
  ecoPackagingBonus: number;
}

export interface ActiveGreenPointRule extends GreenPointRule {
  pointValue: number;
}

export interface GreenPointRuleVersion extends GreenPointRule {
  id: string;
  version: number;
  isActive: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
  updatedBy: { fullName: string; email: string } | null;
}

export interface GreenPointSummary {
  totals: Record<GreenPointTransactionType, number>;
  outstandingBalance: string;
  accountsWithBalance: number;
  recent: (GreenPointTransaction & { user: { fullName: string; email: string } })[];
}

export const transactionTypeLabels: Record<GreenPointTransactionType, string> = {
  EARN: 'Tích điểm',
  SPEND: 'Dùng điểm',
  REFUND: 'Hoàn điểm',
  REVOKE: 'Thu hồi',
  ADJUST: 'Điều chỉnh',
};
