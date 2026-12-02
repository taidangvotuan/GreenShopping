'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Pagination } from '../../../shared/components/ui/pagination';
import { useCurrentUser } from '../../auth-user/hooks/use-current-user';
import { dateTime, money, panel } from '../../cart-order/components/checkout-summary';
import {
  codShipmentLabel,
  orderCode,
  ShipmentTimeline,
  shipmentLabels,
  StatusBadge,
} from '../../cart-order/components/order-status-timeline';
import { ordersKey } from '../../cart-order/services/order-api';
import { shippingMethodLabels } from '../../cart-order/shipping-methods';
import type { ManagedShipment, ShipmentEventSource, ShipmentStatus } from '../../cart-order/types';
import { shipmentApi } from '../services/shipment-api';

const transitions: Partial<Record<ShipmentStatus, ShipmentStatus[]>> = {
  PROCESSING: ['READY'],
  READY: ['IN_TRANSIT'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'DELIVERY_FAILED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED'],
  DELIVERY_FAILED: ['IN_TRANSIT'],
};
const filters: ShipmentStatus[] = [
  'PROCESSING',
  'READY',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
];

export function ShipmentManagement({ view }: { view: 'seller' | 'operations' }) {
  const { user } = useCurrentUser();
  const canPrepare = view === 'seller' && !!user?.roles.includes('SELLER');
  const canOperate = view === 'operations' && !!user?.roles.some((role) => role === 'STAFF' || role === 'ADMIN');
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<ShipmentStatus | ''>('');
  const query = useQuery({
    queryKey: ['manage-shipments', page, filter],
    queryFn: () => shipmentApi.manage(page, filter),
  });
  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <h1 className="text-3xl font-bold">Quản lý tiến độ giao hàng</h1>
      <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
        {view === 'seller'
          ? 'Xác nhận đơn đã sẵn sàng để tạo vận đơn mô phỏng. Tiến độ giao hàng sẽ xuất hiện bên dưới.'
          : 'Dùng trình mô phỏng để thử các mốc giao hàng. Chọn cập nhật ngoại lệ nếu cần xử lý thủ công.'}
      </p>
      <label className="flex flex-wrap items-center gap-3 text-sm font-medium">
        Trạng thái
        <select
          className="rounded-lg border border-gray-300 bg-white p-2"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value as ShipmentStatus | '');
            setPage(1);
          }}
        >
          <option value="">Tất cả trạng thái</option>
          {filters.map((status) => (
            <option key={status} value={status}>
              {shipmentLabels[status]}
            </option>
          ))}
        </select>
      </label>
      <ErrorMessage error={query.error} />
      {query.isPending && <p role="status">Đang tải tiến độ giao hàng…</p>}
      {query.data?.items.length === 0 && <p>Chưa có đơn con cần theo dõi ở trang này.</p>}
      {query.data?.items.map((shipment) => (
        <ShipmentRow
          key={shipment.id}
          shipment={shipment}
          canPrepare={canPrepare}
          canOperate={canOperate}
        />
      ))}
      {query.data && (
        <Pagination
          page={page}
          pageSize={query.data.pageSize}
          total={query.data.total}
          onChange={setPage}
        />
      )}
    </section>
  );
}

function ShipmentRow({
  shipment,
  canPrepare,
  canOperate,
}: {
  shipment: ManagedShipment;
  canPrepare: boolean;
  canOperate: boolean;
}) {
  const [manual, setManual] = useState(false);
  const cache = useQueryClient();
  const update = useMutation({
    mutationFn: ({ status, source, note }: { status: ShipmentStatus; source: ShipmentEventSource; note: string }) =>
      shipmentApi.update(shipment.id, shipment.status, status, source, note),
    onSuccess: async () => {
      setManual(false);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['manage-shipments'] }),
        cache.invalidateQueries({ queryKey: ordersKey }),
        cache.invalidateQueries({ queryKey: ['manage-payments'] }),
      ]);
    },
  });
  const processing = shipment.status === 'PROCESSING';
  const possible = canOperate || (canPrepare && processing) ? transitions[shipment.status] ?? [] : [];
  const source: ShipmentEventSource = canOperate
    ? processing || manual ? 'MANUAL' : 'SIMULATION'
    : 'SELLER';
  const { masterOrder } = shipment;
  const isGreenShipping = shipment.shippingMethod === 'GREEN';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const status = (canOperate ? fields.get('status') : 'READY') as ShipmentStatus;
    if (possible.includes(status))
      update.mutate({ status, source, note: String(fields.get('note') ?? '') });
  }

  return (
    <details className={panel}>
      <summary className="cursor-pointer">
        <span className="ml-2 inline-flex max-w-[calc(100%_-_1.5rem)] flex-wrap items-center gap-x-3 gap-y-2 align-middle">
          <strong>
            {shipment.shopName} · {orderCode(masterOrder.id)}
          </strong>
          <StatusBadge
            label={shipmentLabels[shipment.status]}
            tone={
              shipment.status === 'DELIVERY_FAILED'
                ? 'red'
                : shipment.status === 'DELIVERED'
                  ? 'green'
                  : 'neutral'
            }
          />
          <StatusBadge
            label={shippingMethodLabels[shipment.shippingMethod]}
            tone={isGreenShipping ? 'green' : 'neutral'}
          />
          <span className="text-sm text-gray-600">{dateTime(shipment.updatedAt)}</span>
        </span>
      </summary>
      <div className="mt-4 grid gap-5 border-t border-gray-100 pt-4 lg:grid-cols-2">
        <div className="space-y-3 text-sm">
          <p>
            {shipment.shipment
              ? `Mã theo dõi ${shipment.shipment.trackingCode}`
              : 'Chưa tạo vận đơn'}
          </p>
          <p>
            Người nhận {masterOrder.recipientName} · {masterOrder.phone}
          </p>
          <p>
            {masterOrder.addressLine}, {masterOrder.ward}, {masterOrder.province}
          </p>
          <p>{shipment.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ')}</p>
          {shipment.ecoPackaging && <p className="text-primary-900">Yêu cầu đóng gói xanh</p>}
          {masterOrder.payment.method === 'COD' && (
            <p>
              {codShipmentLabel(shipment.status, shipment.grandTotal, masterOrder.payment.codReconciledAt)} ·{' '}
              {money(shipment.grandTotal)}
            </p>
          )}
          <ShipmentTimeline history={shipment.history} />
        </div>
        {possible.length > 0 && (
          <form key={shipment.status} className="space-y-3" onSubmit={submit}>
            {isGreenShipping && processing && (
              <p className="rounded-lg bg-green-50 p-3 text-sm text-green-900">
                Hệ thống sẽ tạo vận đơn giao bằng xe điện mô phỏng cho đơn này.
              </p>
            )}
            {canOperate && (
              <>
                {processing ? (
                  <p className="text-sm text-gray-700">
                    Việc xác nhận sẵn sàng thuộc về người bán. Nếu cần hỗ trợ thay, hãy ghi lý do.
                  </p>
                ) : (
                  <label className="block text-sm font-medium">
                    Cách cập nhật
                    <select
                      className="mt-1 block w-full rounded-lg border border-gray-300 bg-white p-2"
                      value={source}
                      onChange={(event) => setManual(event.target.value === 'MANUAL')}
                    >
                      <option value="SIMULATION">Mô phỏng vận chuyển</option>
                      <option value="MANUAL">Cập nhật ngoại lệ</option>
                    </select>
                  </label>
                )}
                <label className="block text-sm font-medium">
                  Mốc giao hàng mới
                  <select
                    name="status"
                    className="mt-1 block w-full rounded-lg border border-gray-300 bg-white p-2"
                  >
                    {possible.map((status) => (
                      <option key={status} value={status}>
                        {shipmentLabels[status]}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <Input
              label={source === 'MANUAL' ? 'Lý do ngoại lệ hiển thị cho người mua' : 'Ghi chú cho người mua'}
              name="note"
              maxLength={500}
              required={source === 'MANUAL'}
            />
            <Button className="bg-primary-900" type="submit" isLoading={update.isPending}>
              {source === 'SELLER'
                ? 'Sẵn sàng giao và tạo vận đơn'
                : source === 'MANUAL'
                  ? 'Lưu cập nhật ngoại lệ'
                  : 'Mô phỏng mốc giao hàng'}
            </Button>
            <ErrorMessage error={update.error} />
          </form>
        )}
      </div>
    </details>
  );
}
