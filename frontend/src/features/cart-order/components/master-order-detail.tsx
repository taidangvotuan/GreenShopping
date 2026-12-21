'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { ShopIcon } from '../../../shared/components/ui/shop-icon';
import { PointEntries } from '../../green-coins/components/point-entries';
import { RefundStatus } from '../../payment-refund/components/refund-status';
import { CarbonFootprintCard } from '../../shipment-carbon/components/carbon-footprint-card';
import { formatCo2 } from '../../shipment-carbon/carbon-format';
import { codAmounts } from '../cod-amounts';
import { managedOrderApi, managedOrdersKey, orderApi, ordersKey } from '../services/order-api';
import { shippingMethodLabels } from '../shipping-methods';
import { dateTime, money, panel, primaryLink, Summary } from './checkout-summary';
import { CancelMasterOrderAction, CancelSubOrderAction } from './order-cancel-action';
import {
  buyerOrderPaymentLabel,
  codShipmentLabel,
  hasAhamoveShipment,
  OrderProgress,
  orderCode,
  orderStatusLabel,
  orderTone,
  paymentDisplayStatus,
  paymentMethodLabels,
  paymentTone,
  ShipmentTimeline,
  shipmentStatusLabel,
  shipmentTone,
  shipmentTrackingLabel,
  StatusBadge,
} from './order-status-timeline';

export function MasterOrderDetail({ id, view = 'buyer' }: { id: string; view?: 'buyer' | 'operations' }) {
  const managed = view === 'operations';
  const order = useQuery({
    queryKey: managed ? [...managedOrdersKey, 'detail', id] : [...ordersKey, id],
    queryFn: () => (managed ? managedOrderApi.get(id) : orderApi.get(id)),
    ...(managed && { gcTime: 0, staleTime: 0 }),
    retry: false,
    refetchInterval: (query) => {
      const order = query.state.data;
      if (!order || order.status === 'CANCELLED') return false;
      const awaitingCod =
        paymentDisplayStatus(order.payment, order.grandTotal) === 'PENDING_MANUAL_RECONCILIATION';
      return order.status !== 'COMPLETED' || awaitingCod ? 15_000 : false;
    },
  });
  if (order.isPending) return <p role="status">Đang tải tiến độ đơn hàng…</p>;
  const backLink = (
    <Link href={managed ? '/admin/orders' : '/orders'} className="text-sm font-semibold text-primary-900">
      ← {managed ? 'Tra cứu đơn hàng' : 'Đơn hàng của bạn'}
    </Link>
  );
  if (!order.data || (managed && order.isError)) {
    return (
      <div className="space-y-4">
        {managed && backLink}
        <ErrorMessage error={order.error} />
      </div>
    );
  }
  const { data } = order;
  const delivered = data.subOrders.filter((subOrder) => subOrder.status === 'DELIVERED').length;
  const payment = data.payment;
  const waiting = data.status === 'AWAITING_PAYMENT';
  const isStagingOrder = hasAhamoveShipment(data);
  const paidOnline = payment.method !== 'COD' && payment.status === 'SUCCEEDED';
  const canCancelWholeOrder =
    data.subOrders.length > 0 && data.subOrders.every((subOrder) => subOrder.status === 'PROCESSING');
  const savedGrams = data.subOrders.reduce(
    (sum, subOrder) => sum + (subOrder.status === 'CANCELLED' ? 0 : (subOrder.carbonMetric?.savedGrams ?? 0)),
    0,
  );

  return (
    <div className="space-y-5">
      {backLink}
      <h1 className="text-3xl font-bold">{managed ? 'Chi tiết đơn hàng' : 'Theo dõi đơn hàng'}</h1>
      <ErrorMessage error={order.error} />
      {isStagingOrder && (
        <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
          Đơn có vận đơn thử trên Ahamove Staging.
          {payment.method === 'COD' && ' Số tiền COD hiển thị chỉ dùng để tham khảo.'}
        </p>
      )}
      <section className="rounded-xl bg-primary-100 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-primary-900">Đơn tổng</p>
            <h2 className="text-2xl font-bold">{orderCode(id)}</h2>
            {managed && <p className="select-all break-all text-xs text-gray-600">{data.id}</p>}
          </div>
          <StatusBadge label={orderStatusLabel(data)} tone={orderTone[data.status]} />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-700">
          <p>Đặt ngày {dateTime(data.createdAt)}</p>
          <p className="flex items-center gap-2">
            <ShopIcon name="truck" /> {delivered}/{data.subOrders.length} đơn con đã giao
            {isStagingOrder ? ' thử' : ''}
          </p>
          <p>Cập nhật {dateTime(data.updatedAt)}</p>
        </div>
        <div className="mt-5 space-y-4">
          <OrderProgress order={data} />
          {!managed && (
            <CancelMasterOrderAction key={id} orderId={id} canCancel={canCancelWholeOrder} paidOnline={paidOnline} />
          )}
        </div>
      </section>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {data.subOrders.map((subOrder) => (
            <section key={subOrder.id} className={`${panel} space-y-4`}>
              <header className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{subOrder.shopName}</h2>
                  <p className="text-sm text-gray-600">{money(subOrder.grandTotal)}</p>
                </div>
                <StatusBadge
                  label={shipmentStatusLabel(subOrder.status, subOrder.shipment?.provider)}
                  tone={shipmentTone[subOrder.status]}
                />
              </header>
              <ul className="space-y-2 text-sm">
                {subOrder.items.map((item) => (
                  <li key={item.id} className="flex items-center gap-2">
                    {item.imageUrl && (
                      <img src={item.imageUrl} alt="" className="size-10 rounded object-cover" />
                    )}
                    <Link href={`/products/${item.productId}`} className="hover:underline">
                      {item.productName}
                    </Link>
                    <span>× {item.quantity}</span>
                  </li>
                ))}
              </ul>
              <div className="space-y-3 rounded-lg border border-gray-200 p-4">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <ShopIcon name="truck" />
                  {shippingMethodLabels[subOrder.shippingMethod]} · {money(subOrder.shippingFee)}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <ShopIcon name="package" />
                  <span className="min-w-0 break-words">
                    {subOrder.status === 'CANCELLED' && !subOrder.shipment
                      ? 'Đơn con đã hủy'
                      : shipmentTrackingLabel(subOrder.shipment, subOrder.history)}
                  </span>
                </p>
                {subOrder.packagingOption ? (
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    Bao bì: {subOrder.packagingOption.name}
                    {subOrder.packagingOption.isEco && (
                      <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-900">
                        Bao bì xanh
                      </span>
                    )}
                  </p>
                ) : (
                  subOrder.ecoPackaging && <p className="text-sm text-primary-900">Đóng gói xanh</p>
                )}
                {subOrder.attemptCount > 0 && subOrder.status !== 'DELIVERED' && (
                  <p className="text-sm text-amber-800">Đã giao thất bại {subOrder.attemptCount}/2 lần.</p>
                )}
                <ShipmentTimeline history={subOrder.history} />
                {subOrder.carbonMetric && subOrder.status !== 'CANCELLED' && (
                  <CarbonFootprintCard carbon={subOrder.carbonMetric} />
                )}
                <PointEntries entries={subOrder.pointTransactions} />
                {subOrder.refund && <RefundStatus refund={subOrder.refund} />}
                {!managed && subOrder.status === 'PROCESSING' && (
                  <CancelSubOrderAction
                    orderId={id}
                    subOrderId={subOrder.id}
                    shopName={subOrder.shopName}
                    paidOnline={paidOnline}
                  />
                )}
                {payment.method === 'COD' && subOrder.status !== 'CANCELLED' && (
                  <p className="text-sm text-gray-600">
                    {subOrder.shipment?.provider === 'AHAMOVE_STAGING'
                      ? 'COD dự kiến'
                      : codShipmentLabel(
                          subOrder.status,
                          subOrder.grandTotal,
                          payment.codReconciledAt,
                        )}{' '}
                    · {money(subOrder.grandTotal)}
                  </p>
                )}
              </div>
            </section>
          ))}
        </div>
        <aside className="space-y-4">
          <Summary title="Chi tiết thanh toán" totals={data} code={data.voucherCode} cod={codAmounts(data)}>
            <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-gray-700">
              {payment.method === 'COD'
                ? (isStagingOrder ? 'COD thử nghiệm' : 'Thanh toán khi nhận hàng')
                : paymentMethodLabels[payment.method]}
              <StatusBadge
                label={buyerOrderPaymentLabel(data)}
                tone={
                  payment.method === 'COD' && payment.status === 'PENDING'
                    ? 'neutral'
                    : paymentTone[paymentDisplayStatus(payment, data.grandTotal)]
                }
              />
            </p>
            {!managed && waiting && (
              <Link className={primaryLink} href={`/checkout/result?order=${id}`}>
                Tiếp tục thanh toán
              </Link>
            )}
            <PointEntries entries={data.pointTransactions ?? []} />
          </Summary>
          {savedGrams > 0 && (
            <p className={`${panel} text-sm font-medium text-primary-900`}>
              {managed ? 'Đơn hàng này' : 'Lựa chọn xanh của bạn'} giúp giảm {formatCo2(savedGrams)} so với giao tiêu chuẩn.
            </p>
          )}
          {!managed && data.subOrders.some((subOrder) => subOrder.refund) && (
            <Link href={`/orders/${id}/refund`} className="block text-sm font-semibold text-primary-900 underline">
              Xem trạng thái hoàn tiền
            </Link>
          )}
          <section className={`${panel} space-y-2 text-sm`}>
            <h2 className="flex items-center gap-2 font-semibold">
              <ShopIcon name="pin" /> Địa chỉ nhận hàng
            </h2>
            <p>
              {data.recipientName} · {data.phone}
            </p>
            <p>
              {data.addressLine}, {data.ward}, {data.province}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
