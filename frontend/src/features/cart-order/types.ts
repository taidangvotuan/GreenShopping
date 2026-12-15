import type { GreenPointTransactionType } from '../green-coins/types';
import type { CarbonEstimate, CarbonTotals } from '../shipment-carbon/types';
import type { ProductStatus, ShopStatus } from '../shop-product/types';

export type PaymentMethod = 'MOCK' | 'COD' | 'VNPAY';
export type ShippingMethod = 'STANDARD' | 'GREEN';

export interface ShippingSelection {
  shopId: string;
  method: ShippingMethod;
}

/** Eco-Packaging: lựa chọn bao bì theo shop (GET /packaging-options). */
export interface PackagingOption {
  id: string;
  code: string;
  name: string;
  description: string | null;
  /** Phát thải ước tính cho một kiện, g CO2e. */
  emissionGrams: number;
  isEco: boolean;
  isDefault: boolean;
  sortOrder: number;
}

export interface PackagingSelection {
  shopId: string;
  packagingOptionId: string;
}

export interface ShippingOption {
  method: ShippingMethod;
  shippingFee: number;
}

export type GreenShippingUnavailableReason = 'UNKNOWN_WEIGHT' | 'OVER_WEIGHT_LIMIT';

/** PENDING_MANUAL_RECONCILIATION: COD đã giao đủ, chờ đối soát tiền thu hộ (backend không tự SUCCEEDED). */
export type PaymentStatus =
  | 'PENDING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'PENDING_MANUAL_RECONCILIATION';
export type OrderStatus =
  'AWAITING_PAYMENT' | 'PROCESSING' | 'SHIPPING' | 'DELIVERY_ISSUE' | 'COMPLETED' | 'CANCELLED';
export type ShipmentStatus =
  | 'AWAITING_PAYMENT'
  | 'PROCESSING'
  | 'READY'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'DELIVERY_FAILED'
  | 'CANCELLED';
export type MockOutcome = Extract<PaymentStatus, 'SUCCEEDED' | 'FAILED' | 'CANCELLED'>;

/** Sản phẩm trong GET /cart — khớp `productSelect` của CartService (backend). */
export interface CartProduct {
  id: string;
  shopId: string;
  name: string;
  price: string;
  stock: number;
  status: ProductStatus;
  shop: { id: string; name: string; shippingFee: string; status: ShopStatus };
  /** Chỉ ảnh chính (sort_order nhỏ nhất) */
  images: { imageUrl: string }[];
}

/** Còn bán: sản phẩm ACTIVE của shop ACTIVE (khớp checkStock ở backend). */
export const isOnSale = (product: CartProduct): boolean =>
  product.status === 'ACTIVE' && product.shop.status === 'ACTIVE';

export interface CartItem {
  id: string;
  quantity: number;
  revision: number;
  product: CartProduct;
}

export interface Discounts {
  voucherCode?: string;
  points?: number;
}

export interface QuoteInput extends Discounts {
  cartItemIds?: string[];
  buyNow?: { productId: string; quantity: number };
  shippingSelections?: ShippingSelection[];
  packagingSelections?: PackagingSelection[];
  /** Tỉnh nhận hàng — chỉ dùng ước lượng quãng đường khi báo giá CO2e. */
  province?: string;
}

export interface Totals {
  subtotal: number | string;
  shippingFee: number | string;
  voucherDiscount: number | string;
  pointDiscount: number | string;
  grandTotal: number | string;
}

export interface Quote extends Totals {
  grandTotal: number;
  /** Green Score công khai cao nhất trong các sản phẩm được chọn, kể cả Mua ngay. */
  maxGreenScore: number | null;
  paymentMethods: PaymentMethod[];
  voucherCode: string | null;
  promotionError: string | null;
  /** Mức tiền hàng tối thiểu của voucher đang nhập (null nếu không có voucher hợp lệ). */
  promotionMinSubtotal: number | null;
  /** Số tiền hàng còn thiếu để đủ điều kiện voucher (0 = đủ). */
  promotionShortfall: number;
  pointsError: string | null;
  pointBalance: string;
  pointLimit: number;
  pointValue: number;
  pointsUsed: number;
  /** Tổng CO2e của đơn và phần tiết kiệm so với giao tiêu chuẩn + bao bì thường. */
  carbon: CarbonTotals;
  /** Green Coins dự kiến nhận khi mọi đơn con giao thành công. */
  estimatedPoints: number;
  shops: (Totals & {
    shopId: string;
    shopName: string;
    shippingMethod: ShippingMethod;
    shippingOptions: ShippingOption[];
    shipmentWeightGrams: number | null;
    greenShippingUnavailableReason: GreenShippingUnavailableReason | null;
    packagingOptionId: string | null;
    ecoPackaging: boolean;
    carbon: CarbonEstimate;
    estimatedPoints: number;
    items: {
      productId: string;
      name: string;
      imageUrl: string | null;
      quantity: number;
      unitPrice: number;
    }[];
  })[];
}

export interface DeliveryAddress {
  recipientName: string;
  phone: string;
  province: string;
  ward: string;
  addressLine: string;
}

export interface SavedAddress extends DeliveryAddress {
  id: string;
  isDefault: boolean;
}

export interface CheckoutInput extends QuoteInput {
  requestId: string;
  expectedTotal: number;
  address: DeliveryAddress;
  paymentMethod: PaymentMethod;
}

export interface PaymentSummary {
  method: PaymentMethod;
  status: PaymentStatus;
  /** Số tiền hiện hành. COD: số còn phải thu, đã trừ đơn con bị hủy; tổng ban đầu là grandTotal của đơn (GS-02). */
  amount: string;
  expiresAt: string | null;
  resolvedAt: string | null;
  codReconciledAt: string | null;
}

export interface OrderSummary {
  id: string;
  status: OrderStatus;
  grandTotal: string;
  createdAt: string;
  payment: PaymentSummary;
  subOrders: {
    id: string;
    shopName: string;
    status: ShipmentStatus;
    shippingMethod: ShippingMethod;
    shipment?: Pick<ShipmentTracking, 'provider'> | null;
    carbonMetric?: Pick<CarbonEstimate, 'totalGrams' | 'savedGrams'> | null;
    items: { productName: string; quantity: number }[];
  }[];
}

export type ShipmentEventSource = 'SELLER' | 'SIMULATION' | 'MANUAL' | 'AHAMOVE' | 'CUSTOMER';
export type ShipmentProvider = 'SIMULATION' | 'AHAMOVE_STAGING';
export type DispatchStatus = 'PENDING' | 'CREATING' | 'CREATED' | 'FAILED' | 'UNKNOWN';

export interface ShipmentTracking {
  trackingCode: string | null;
  provider: ShipmentProvider | null;
  dispatchStatus: DispatchStatus | null;
  dispatchStartedAt: string | null;
  /** GS-07: mốc tiến độ mới nhất của hãng (Ahamove), kể cả tin không đổi trạng thái nội bộ. */
  providerStatusAt: string | null;
  createdAt: string;
}

export interface ShipmentEvent {
  id: number;
  status: ShipmentStatus;
  source: ShipmentEventSource | null;
  note: string | null;
  createdAt: string;
}

export type RefundStatus = 'PENDING' | 'COMPLETED';

export interface RefundSummary {
  id: string;
  amount: string;
  status: RefundStatus;
  reason: string;
  createdAt: string;
  processedAt: string | null;
}

export interface PointEntry {
  id: string;
  type: GreenPointTransactionType;
  points: number;
  note: string | null;
  createdAt: string;
}

export interface PackagingSummary {
  code: string;
  name: string;
  isEco: boolean;
  emissionGrams?: number;
}

export interface SubOrder extends Totals {
  id: string;
  shopId: string;
  shopName: string;
  status: ShipmentStatus;
  ecoPackaging: boolean;
  shippingMethod: ShippingMethod;
  /** UC-12: số lần giao thất bại (tối đa 2). */
  attemptCount: number;
  /** Bao bì đã chọn lúc đặt; checkout thử lại dùng để khôi phục lựa chọn (GS-05). */
  packagingOptionId: string | null;
  packagingOption: PackagingSummary | null;
  carbonMetric: (CarbonEstimate & { createdAt: string }) | null;
  refund: RefundSummary | null;
  pointTransactions: PointEntry[];
  shipment: ShipmentTracking | null;
  history: ShipmentEvent[];
  items: {
    id: string;
    productId: string;
    productName: string;
    imageUrl: string | null;
    unitPrice: string;
    quantity: number;
    /** Chỉ chi tiết của người mua trả về mã dòng giỏ để thanh toán lại. */
    sourceCartItemId?: string | null;
  }[];
}

export interface MasterOrder
  extends DeliveryAddress, Totals, Omit<OrderSummary, 'subOrders' | 'grandTotal'> {
  pointsUsed: number;
  voucherCode: string | null;
  serverTime: string;
  updatedAt: string;
  subOrders: SubOrder[];
  /** Bút toán điểm cấp đơn tổng (dùng điểm khi đặt, hoàn điểm khi thanh toán thất bại). */
  pointTransactions: PointEntry[];
}

export interface PageResult<T> {
  items: T[];
  total: number;
  pageSize: number;
}

export interface ManagedOrder
  extends Pick<OrderSummary, 'id' | 'status' | 'grandTotal' | 'createdAt'>,
    Pick<DeliveryAddress, 'recipientName' | 'phone'> {
  payment: PaymentSummary | null;
  subOrderCount: number;
  hasStagingShipment: boolean;
}

export interface ManagedOrderParams {
  search: string;
  shop: string;
  status: OrderStatus | '';
  paymentStatus: PaymentStatus | '';
  from: string;
  to: string;
  page: number;
}

export interface ManagedRefund extends RefundSummary {
  paymentId: string;
  subOrderId: string;
  processNote: string | null;
  subOrder: { id: string; shopName: string; masterOrderId: string; status: ShipmentStatus };
  payment: { method: PaymentMethod; vnpayTransactionNo: string | null };
  requestedBy: { fullName: string; email: string } | null;
  processedBy: { fullName: string; email: string } | null;
}

/** GS-06: kết quả Admin ghi nhận cho ca VNPAY báo thành công sau khi đơn đã hết hạn / bị hủy. */
export type LateVnpayResolution = 'REFUNDED' | 'NOT_CHARGED';

export interface LateVnpayResolutionInfo {
  lateResolution: LateVnpayResolution | null;
  lateResolutionNote: string | null;
  lateResolvedAt: string | null;
  lateResolvedBy: { id: string; fullName: string } | null;
}

export interface ManagedPayment extends PaymentSummary, LateVnpayResolutionInfo {
  id: string;
  amount: string;
  createdAt: string;
  vnpayTransactionNo: string | null;
  hasStagingShipment: boolean;
  masterOrder: { id: string; recipientName: string; status: OrderStatus };
  events: { id: number; status: PaymentStatus; createdAt: string }[];
}

export interface ManagedShipment extends Pick<
  SubOrder,
  'id' | 'shopName' | 'status' | 'shipment' | 'history' | 'ecoPackaging' | 'shippingMethod' | 'attemptCount'
> {
  packagingOption: PackagingSummary | null;
  carbonMetric: Pick<CarbonEstimate, 'totalGrams' | 'savedGrams' | 'distanceBand'> | null;
  grandTotal: string;
  updatedAt: string;
  masterOrder: DeliveryAddress & {
    id: string;
    payment: Pick<PaymentSummary, 'method' | 'codReconciledAt'>;
  };
  items: { productName: string; quantity: number }[];
}
