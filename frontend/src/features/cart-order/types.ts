import type { ProductStatus, ShopStatus } from '../shop-product/types';

export type PaymentMethod = 'MOCK' | 'COD' | 'VNPAY';
export type ShippingMethod = 'STANDARD' | 'GREEN';

export interface ShippingSelection {
  shopId: string;
  method: ShippingMethod;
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
  shops: (Totals & {
    shopId: string;
    shopName: string;
    shippingMethod: ShippingMethod;
    shippingOptions: ShippingOption[];
    shipmentWeightGrams: number | null;
    greenShippingUnavailableReason: GreenShippingUnavailableReason | null;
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
    items: { productName: string; quantity: number }[];
  }[];
}

export type ShipmentEventSource = 'SELLER' | 'SIMULATION' | 'MANUAL' | 'AHAMOVE';
export type ShipmentProvider = 'SIMULATION' | 'AHAMOVE_STAGING';
export type DispatchStatus = 'PENDING' | 'CREATING' | 'CREATED' | 'FAILED' | 'UNKNOWN';

export interface ShipmentTracking {
  trackingCode: string | null;
  provider: ShipmentProvider | null;
  dispatchStatus: DispatchStatus | null;
  dispatchStartedAt: string | null;
  createdAt: string;
}

export interface ShipmentEvent {
  id: number;
  status: ShipmentStatus;
  source: ShipmentEventSource | null;
  note: string | null;
  createdAt: string;
}

export interface SubOrder extends Totals {
  id: string;
  shopId: string;
  shopName: string;
  status: ShipmentStatus;
  ecoPackaging: boolean;
  shippingMethod: ShippingMethod;
  shipment: ShipmentTracking | null;
  history: ShipmentEvent[];
  items: {
    id: string;
    productId: string;
    productName: string;
    imageUrl: string | null;
    unitPrice: string;
    quantity: number;
    sourceCartItemId: string | null;
  }[];
}

export interface MasterOrder
  extends DeliveryAddress, Totals, Omit<OrderSummary, 'subOrders' | 'grandTotal'> {
  pointsUsed: number;
  voucherCode: string | null;
  serverTime: string;
  updatedAt: string;
  subOrders: SubOrder[];
}

export interface PageResult<T> {
  items: T[];
  total: number;
  pageSize: number;
}

export interface ManagedPayment extends PaymentSummary {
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
  'id' | 'shopName' | 'status' | 'shipment' | 'history' | 'ecoPackaging' | 'shippingMethod'
> {
  grandTotal: string;
  updatedAt: string;
  masterOrder: DeliveryAddress & {
    id: string;
    payment: Pick<PaymentSummary, 'method' | 'codReconciledAt'>;
  };
  items: { productName: string; quantity: number }[];
}
