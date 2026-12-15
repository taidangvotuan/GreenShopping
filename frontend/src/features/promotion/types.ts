export interface Promotion {
  id: string;
  code: string;
  name: string;
  type: 'FIXED' | 'PERCENT';
  value: string;
  minSubtotal: string;
  minGreenScore: string | null;
  maxDiscount: string | null;
  eligibility: 'ALL' | 'NEW_CUSTOMER' | 'REFERRER';
  minReferrals: number;
  perUserLimit: number;
  startsAt: string;
  endsAt: string;
  active: boolean;
}

/** Các trường theo tài khoản chỉ có trong phản hồi /promotions/me. */
export interface AvailablePromotion extends Promotion {
  eligible?: boolean;
  eligibilityError?: string | null;
  usedCount?: number;
}

export interface PromotionInput extends Omit<
  Promotion,
  'id' | 'value' | 'minSubtotal' | 'minGreenScore' | 'maxDiscount'
> {
  value: number;
  minSubtotal: number;
  minGreenScore: number | null;
  maxDiscount: number | null;
}
