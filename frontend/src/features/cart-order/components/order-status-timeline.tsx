import { Check, X } from 'lucide-react';
import type {
  MasterOrder,
  OrderStatus,
  OrderSummary,
  PaymentMethod,
  PaymentStatus,
  PaymentSummary,
  ShipmentEvent,
  ShipmentEventSource,
  ShipmentProvider,
  ShipmentStatus,
  ShipmentTracking,
} from '../types';
import { dateTime } from './checkout-summary';

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  COD: 'COD',
  MOCK: 'Thanh toán online mô phỏng',
  VNPAY: 'VNPAY Sandbox',
};

export const paymentLabels: Record<PaymentStatus, string> = {
  PENDING: 'Chờ thanh toán',
  SUCCEEDED: 'Thành công',
  FAILED: 'Thất bại',
  EXPIRED: 'Hết hạn',
  CANCELLED: 'Đã hủy',
  PENDING_MANUAL_RECONCILIATION: 'Chờ đối soát',
};

type PaymentState = Pick<PaymentSummary, 'method' | 'status' | 'codReconciledAt'> &
  Partial<Pick<PaymentSummary, 'amount'>>;

/** COD-01: số còn phải thu của giao dịch (giảm khi hủy đơn con) đúng hơn tổng ban đầu của đơn. */
const dueAmount = (payment: PaymentState, amount: number | string) => Number(payment.amount ?? amount);

export function paymentDisplayStatus(payment: PaymentState, amount: number | string): PaymentStatus {
  // Older COD orders could be marked SUCCEEDED solely on delivery.
  if (
    payment.method === 'COD' &&
    payment.status === 'SUCCEEDED' &&
    dueAmount(payment, amount) > 0 &&
    !payment.codReconciledAt
  ) {
    return 'PENDING_MANUAL_RECONCILIATION';
  }
  return payment.status;
}

export function paymentStatusLabel(payment: PaymentState, amount: number | string) {
  const status = paymentDisplayStatus(payment, amount);
  if (payment.method === 'COD') {
    if (status === 'SUCCEEDED') {
      return dueAmount(payment, amount) === 0 ? 'Không cần thu COD' : 'Đã đối soát COD';
    }
    if (status === 'PENDING') return 'Thu tiền khi nhận hàng';
  }
  return paymentLabels[status];
}

export function codShipmentLabel(
  status: ShipmentStatus,
  amount: number | string,
  codReconciledAt: string | null,
) {
  if (Number(amount) === 0) return 'Không cần thu COD';
  if (codReconciledAt) return 'COD đã đối soát';
  return status === 'DELIVERED' ? 'Chưa xác nhận thu COD' : 'Tiền COD khi nhận hàng';
}
export const orderLabels: Record<OrderStatus, string> = {
  AWAITING_PAYMENT: 'Chờ thanh toán',
  PROCESSING: 'Đang xử lý',
  SHIPPING: 'Đang giao',
  DELIVERY_ISSUE: 'Có đơn giao thất bại',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
};
export const shipmentLabels: Record<ShipmentStatus, string> = {
  AWAITING_PAYMENT: 'Chờ thanh toán',
  PROCESSING: 'Đang chuẩn bị',
  READY: 'Sẵn sàng giao',
  IN_TRANSIT: 'Đang vận chuyển',
  OUT_FOR_DELIVERY: 'Đang giao đến bạn',
  DELIVERED: 'Đã giao',
  DELIVERY_FAILED: 'Giao thất bại',
  CANCELLED: 'Đã hủy',
};

const shipmentSourceLabels: Record<ShipmentEventSource, string> = {
  SELLER: 'Người bán xác nhận',
  SIMULATION: 'Mô phỏng vận chuyển',
  MANUAL: 'Điều phối cập nhật ngoại lệ',
  AHAMOVE: 'Ahamove Staging',
  CUSTOMER: 'Khách hàng hủy',
};

type OrderForDisplay = Pick<OrderSummary, 'status' | 'payment' | 'subOrders'>;

export function hasAhamoveShipment(order: Pick<OrderForDisplay, 'subOrders'>) {
  return order.subOrders.some((item) => item.shipment?.provider === 'AHAMOVE_STAGING');
}

export function orderStatusLabel(order: OrderForDisplay) {
  if (hasAhamoveShipment(order)) {
    if (order.status === 'COMPLETED') return 'Hoàn tất giao hàng thử';
    if (order.status === 'SHIPPING') return 'Đang giao thử';
    if (order.status === 'DELIVERY_ISSUE') return 'Có đơn giao thử thất bại';
  }
  return order.status === 'COMPLETED' && order.payment.method === 'COD'
    ? 'Đã giao đủ'
    : orderLabels[order.status];
}

export function buyerOrderPaymentLabel(order: OrderForDisplay & { grandTotal: number | string }) {
  const status = paymentDisplayStatus(order.payment, order.grandTotal);
  if (
    hasAhamoveShipment(order) &&
    order.payment.method === 'COD' &&
    (status === 'PENDING' || status === 'PENDING_MANUAL_RECONCILIATION')
  ) {
    return 'COD dự kiến cho đơn thử nghiệm';
  }
  return paymentStatusLabel(order.payment, order.grandTotal);
}

export function shipmentStatusLabel(status: ShipmentStatus, provider?: ShipmentProvider | null) {
  return provider === 'AHAMOVE_STAGING'
    ? (stagingShipmentLabels[status] ?? shipmentLabels[status])
    : shipmentLabels[status];
}

const stagingShipmentLabels: Partial<Record<ShipmentStatus, string>> = {
  IN_TRANSIT: 'Đang vận chuyển thử',
  OUT_FOR_DELIVERY: 'Đang giao thử',
  DELIVERED: 'Đã giao thử',
  DELIVERY_FAILED: 'Giao thử thất bại',
};

const dispatchLabels = {
  PENDING: 'Chờ tạo vận đơn thử',
  CREATING: 'Đang tạo vận đơn thử',
  CREATED: 'Đã tạo vận đơn thử',
  FAILED: 'Tạo vận đơn thử thất bại',
  UNKNOWN: 'Chưa xác minh được kết quả tạo vận đơn thử',
};

/** Ahamove hủy trước khi lấy hàng: backend gỡ mã vận đơn và xóa mốc gửi, khác với lần tạo vận đơn bị lỗi. */
export function ahamoveCancelled(shipment: Pick<ShipmentTracking, 'dispatchStatus' | 'dispatchStartedAt'>) {
  return shipment.dispatchStatus === 'FAILED' && !shipment.dispatchStartedAt;
}

/** Khớp MAX_AHAMOVE_RECREATIONS ở backend (ahamove-dispatch.service.ts). */
export const maxAhamoveRecreations = 3;

/** Số lần còn được tạo lại vận đơn sau khi Ahamove hủy trước lúc lấy hàng; null khi Ahamove chưa hủy lần nào. */
export function ahamoveRecreationsLeft(history: Pick<ShipmentEvent, 'source' | 'status'>[]) {
  const cancellations = history.filter(
    ({ source, status }) => source === 'AHAMOVE' && status === 'READY',
  ).length;
  return cancellations ? Math.max(0, maxAhamoveRecreations + 1 - cancellations) : null;
}

export function shipmentTrackingLabel(
  shipment: ShipmentTracking | null,
  history: Pick<ShipmentEvent, 'source' | 'status'>[],
) {
  if (shipment?.trackingCode) {
    return shipment.provider === 'AHAMOVE_STAGING'
      ? `Mã vận đơn Ahamove Staging ${shipment.trackingCode}`
      : `Mã theo dõi ${shipment.trackingCode}`;
  }
  if (shipment && ahamoveCancelled(shipment)) {
    return ahamoveRecreationsLeft(history) === 0
      ? 'Ahamove đã hủy vận đơn thử, chờ chuyển cách giao'
      : 'Ahamove đã hủy vận đơn thử, chờ tạo lại';
  }
  return shipment?.dispatchStatus ? dispatchLabels[shipment.dispatchStatus] : 'Chưa tạo vận đơn';
}

/** Màu badge theo Figma "01 – Design System": Pending · Processing · Shipped · Delivered · Cancelled. */
export type BadgeTone = 'neutral' | 'green' | 'amber' | 'red' | 'blue' | 'purple';

export const orderTone: Record<OrderStatus, BadgeTone> = {
  AWAITING_PAYMENT: 'amber',
  PROCESSING: 'blue',
  SHIPPING: 'purple',
  DELIVERY_ISSUE: 'red',
  COMPLETED: 'green',
  CANCELLED: 'red',
};
export const shipmentTone: Record<ShipmentStatus, BadgeTone> = {
  AWAITING_PAYMENT: 'amber',
  PROCESSING: 'blue',
  READY: 'blue',
  IN_TRANSIT: 'purple',
  OUT_FOR_DELIVERY: 'purple',
  DELIVERED: 'green',
  DELIVERY_FAILED: 'red',
  CANCELLED: 'red',
};
export const paymentTone: Record<PaymentStatus, BadgeTone> = {
  PENDING: 'amber',
  SUCCEEDED: 'green',
  FAILED: 'red',
  EXPIRED: 'red',
  CANCELLED: 'red',
  PENDING_MANUAL_RECONCILIATION: 'amber',
};

export function StatusBadge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const style: Record<BadgeTone, string> = {
    neutral: 'bg-gray-100 text-gray-800',
    green: 'bg-green-100 text-green-800',
    amber: 'bg-orange-100 text-orange-800',
    red: 'bg-red-100 text-red-800',
    blue: 'bg-blue-100 text-blue-800',
    purple: 'bg-purple-100 text-purple-800',
  };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${style[tone]}`}>
      {label}
    </span>
  );
}

export function ShipmentTimeline({ history }: { history: ShipmentEvent[] }) {
  return (
    <ol className="ms-2 space-y-4 border-s border-gray-200 ps-4">
      {[...history].reverse().map((event, index) => (
        <li key={event.id} className="relative flex flex-wrap justify-between gap-x-3 text-sm">
          <span
            aria-hidden
            className={`absolute -start-[21px] top-1.5 size-2.5 rounded-full border-2 ${
              event.status === 'CANCELLED' || event.status === 'DELIVERY_FAILED'
                ? 'border-red-600'
                : 'border-primary-900'
            } ${index ? 'bg-white' : event.status === 'CANCELLED' ? 'bg-red-600' : 'bg-primary-900'}`}
          />
          <div>
            <p className={index ? 'text-gray-700' : 'font-semibold'}>
              {shipmentStatusLabel(
                event.status,
                event.source === 'AHAMOVE' ? 'AHAMOVE_STAGING' : null,
              )}
            </p>
            {event.source && (
              <p className="text-xs text-gray-600">{shipmentSourceLabels[event.source]}</p>
            )}
            {event.note && <p className="text-gray-600">{event.note}</p>}
          </div>
          <time className="text-xs text-gray-600" dateTime={event.createdAt}>
            {dateTime(event.createdAt)}
          </time>
        </li>
      ))}
    </ol>
  );
}

type StepState = 'done' | 'current' | 'failed' | 'upcoming';
interface Step {
  title: string;
  detail: string;
  state: StepState;
}

const SHIPPED: ShipmentStatus[] = ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED'];

/**
 * 4 mốc tiến độ của đơn tổng (Figma Screens/OrderDetail):
 * Đã đặt hàng → Đã thanh toán → Đang giao từng đơn con → Hoàn tất toàn bộ.
 * Đồng bộ với trạng thái thanh toán: online PENDING/FAILED/EXPIRED/CANCELLED → không có mốc giao hàng.
 */
export function buildOrderSteps(
  order: Pick<MasterOrder, 'status' | 'createdAt' | 'payment' | 'subOrders' | 'grandTotal'>,
): Step[] {
  const { payment, status } = order;
  const total = order.subOrders.length;
  const delivered = order.subOrders.filter((s) => s.status === 'DELIVERED').length;
  const shipped = order.subOrders.filter((s) => SHIPPED.includes(s.status)).length;
  const cancelled = status === 'CANCELLED';
  const paymentFailed = ['FAILED', 'EXPIRED', 'CANCELLED'].includes(payment.status);
  const displayPaymentStatus = paymentDisplayStatus(payment, order.grandTotal);
  const awaitingReconciliation = displayPaymentStatus === 'PENDING_MANUAL_RECONCILIATION';
  const isStagingOrder = hasAhamoveShipment(order);

  const paymentStep: Step =
    payment.method === 'COD'
      ? {
          title: isStagingOrder ? 'COD thử nghiệm' : 'Thanh toán khi nhận hàng',
          detail:
            displayPaymentStatus === 'SUCCEEDED'
              ? payment.codReconciledAt
                ? `Đã đối soát COD · ${dateTime(payment.codReconciledAt)}`
                : paymentStatusLabel(payment, order.grandTotal)
              : isStagingOrder && !cancelled
                ? 'COD dự kiến cho đơn thử nghiệm'
                : awaitingReconciliation
                  ? 'Đã giao, chờ quản trị viên đối soát tiền thu hộ'
                  : cancelled
                    ? 'Đơn đã hủy'
                    : 'Thu tiền khi giao',
          state:
            displayPaymentStatus === 'SUCCEEDED'
              ? 'done'
              : awaitingReconciliation
                ? 'current'
                : cancelled
                  ? 'failed'
                  : 'upcoming',
        }
      : payment.status === 'SUCCEEDED'
        ? {
            title: 'Đã thanh toán',
            detail: payment.resolvedAt ? dateTime(payment.resolvedAt) : '',
            state: 'done',
          }
        : paymentFailed
          ? {
              title:
                payment.status === 'EXPIRED' ? 'Hết hạn thanh toán' : 'Thanh toán không thành công',
              detail: 'Đơn đã hủy, không giao hàng',
              state: 'failed',
            }
          : {
              title: 'Chờ thanh toán',
              detail: payment.expiresAt ? `Hạn ${dateTime(payment.expiresAt)}` : '',
              state: 'current',
            };

  const blocked = cancelled || paymentFailed;
  return [
    { title: 'Đã đặt hàng', detail: dateTime(order.createdAt), state: 'done' },
    paymentStep,
    {
      title: blocked
        ? 'Không giao hàng'
        : isStagingOrder
          ? 'Đang thử giao hàng'
          : 'Đang giao từng đơn con',
      detail: blocked
        ? 'Đơn đã hủy'
        : `${delivered} / ${total} đơn con đã giao${isStagingOrder ? ' thử' : ''}`,
      state: blocked
        ? 'failed'
        : delivered === total && total > 0
          ? 'done'
          : shipped > 0 || status === 'DELIVERY_ISSUE'
            ? 'current'
            : 'upcoming',
    },
    {
      title: isStagingOrder
        ? 'Hoàn tất giao hàng thử'
        : payment.method === 'COD'
          ? 'Hoàn tất giao hàng'
          : 'Hoàn tất toàn bộ',
      detail: blocked
        ? '—'
        : status === 'COMPLETED'
          ? isStagingOrder
            ? 'Đã hoàn thành thử nghiệm giao hàng'
            : 'Tất cả đơn con đã giao'
          : `Chờ ${total} đơn con ${isStagingOrder ? 'giao thử xong' : 'giao xong'}`,
      state: blocked ? 'failed' : status === 'COMPLETED' ? 'done' : 'upcoming',
    },
  ];
}

export function OrderProgress({
  order,
}: {
  order: Pick<MasterOrder, 'status' | 'createdAt' | 'payment' | 'subOrders' | 'grandTotal'>;
}) {
  const steps = buildOrderSteps(order);
  return (
    <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Tiến độ đơn hàng">
      {steps.map((step) => (
        <li
          key={step.title}
          className="flex items-start gap-2"
          aria-current={step.state === 'current' ? 'step' : undefined}
        >
          <span
            aria-hidden
            className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${
              step.state === 'done'
                ? 'border-primary-900 bg-primary-900 text-white'
                : step.state === 'failed'
                  ? 'border-red-600 bg-red-600 text-white'
                  : step.state === 'current'
                    ? 'border-primary-900 bg-white'
                    : 'border-gray-400 bg-white'
            }`}
          >
            {step.state === 'done' && <Check className="size-3" strokeWidth={3} />}
            {step.state === 'failed' && <X className="size-3" strokeWidth={3} />}
            {step.state === 'current' && <span className="size-2 rounded-full bg-primary-900" />}
          </span>
          <div className="text-sm">
            <p
              className={`font-semibold ${
                step.state === 'failed'
                  ? 'text-red-800'
                  : step.state === 'upcoming'
                    ? 'text-gray-600'
                    : 'text-gray-900'
              }`}
            >
              {step.title}
              <span className="sr-only">
                {
                  {
                    done: ' — đã xong',
                    current: ' — đang diễn ra',
                    failed: ' — đã hủy',
                    upcoming: ' — chưa tới',
                  }[step.state]
                }
              </span>
            </p>
            {step.detail && <p className="text-xs text-gray-700">{step.detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export const orderCode = (id: string) => `GS-${id.slice(0, 8).toUpperCase()}`;
