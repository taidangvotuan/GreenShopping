'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Pagination } from '../../../shared/components/ui/pagination';
import { SearchInput } from '../../../shared/components/ui/search-input';
import { Select } from '../../../shared/components/ui/select';
import { Textarea } from '../../../shared/components/ui/textarea';
import { useDebounce } from '../../../shared/hooks/use-debounce';
import { getApiErrorMessage } from '../../../shared/lib/api-client';
import { useCurrentUser } from '../../auth-user/hooks/use-current-user';
import { dateTime, money, panel } from '../../cart-order/components/checkout-summary';
import {
  codShipmentLabel,
  orderCode,
  ShipmentTimeline,
  shipmentLabels,
  shipmentStatusLabel,
  ahamoveCancelled,
  ahamoveRecreationsLeft,
  maxAhamoveRecreations,
  shipmentTrackingLabel,
  StatusBadge,
} from '../../cart-order/components/order-status-timeline';
import { ordersKey } from '../../cart-order/services/order-api';
import { shippingMethodLabels } from '../../cart-order/shipping-methods';
import type {
  ManagedShipment,
  ShipmentEventSource,
  ShipmentProvider,
  ShipmentStatus,
} from '../../cart-order/types';
import { greenPointKey } from '../../green-coins/services/green-point-api';
import { refundsKey } from '../../payment-refund/services/refund-api';
import { ahamoveFallbackOpen } from '../ahamove-fallback';
import { shipmentApi } from '../services/shipment-api';

const transitions: Partial<Record<ShipmentStatus, ShipmentStatus[]>> = {
  PROCESSING: ['READY'],
  READY: ['IN_TRANSIT'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'DELIVERY_FAILED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED'],
  // Giao lại khi còn lượt; hủy và hoàn hàng về shop (Admin/Staff, bắt buộc lý do).
  DELIVERY_FAILED: ['IN_TRANSIT', 'CANCELLED'],
};
/** UC-12: khớp MAX_DELIVERY_ATTEMPTS ở backend (sub-order.fsm.ts). */
const maxDeliveryAttempts = 2;
const filters: ShipmentStatus[] = [
  'PROCESSING',
  'READY',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
];
type UpdateSource = Exclude<ShipmentEventSource, 'AHAMOVE'>;
const lookupDelayMs = 60_000;

export function ShipmentManagement({ view }: { view: 'seller' | 'operations' }) {
  const { user } = useCurrentUser();
  const canPrepare = view === 'seller' && !!user?.roles.includes('SELLER');
  const canOperate =
    view === 'operations' && !!user?.roles.some((role) => role === 'STAFF' || role === 'ADMIN');
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<ShipmentStatus | ''>('');
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim());
  const query = useQuery({
    queryKey: ['manage-shipments', page, filter, debounced],
    queryFn: () => shipmentApi.manage(page, filter, debounced),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.carrierMode === 'AHAMOVE_STAGING' ? 10_000 : false,
  });
  const mode = query.data?.carrierMode;
  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <h1 className="text-3xl font-bold">Quản lý tiến độ giao hàng</h1>
      {mode && (
        <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
          {mode === 'AHAMOVE_STAGING'
            ? 'Đơn giao tiêu chuẩn được gửi thử qua Ahamove Staging. Hành trình cập nhật tự động từ Ahamove. Giao bằng xe điện dùng trình mô phỏng của GreenShopping.'
            : view === 'seller'
              ? 'Xác nhận đơn đã sẵn sàng để tạo vận đơn mô phỏng.'
              : 'Dùng trình mô phỏng để thử các mốc giao hàng. Chọn cập nhật ngoại lệ nếu cần xử lý thủ công.'}
        </p>
      )}
      <div className={`${panel} grid gap-3 sm:grid-cols-[1fr_2fr]`}>
        <Select
          label="Trạng thái"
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
        </Select>
        <SearchInput
          label="Tìm đơn giao hàng"
          placeholder={`Mã đơn, mã vận đơn, người nhận, số điện thoại, sản phẩm${view === 'operations' ? ', shop' : ''}`}
          value={search}
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      </div>
      <ErrorMessage error={query.error} />
      {query.isPending && <p role="status">Đang tải tiến độ giao hàng…</p>}
      {query.data?.items.length === 0 &&
        (debounced || filter ? (
          <EmptyState title="Không tìm thấy đơn phù hợp" description="Kiểm tra từ khóa hoặc đổi trạng thái." />
        ) : (
          <p>Chưa có đơn con cần theo dõi ở trang này.</p>
        ))}
      {query.data?.items.map((shipment) => (
        <ShipmentRow
          key={shipment.id}
          shipment={shipment}
          canPrepare={canPrepare}
          canOperate={canOperate}
          mode={mode}
          observedAt={query.dataUpdatedAt}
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
  mode,
  observedAt,
}: {
  shipment: ManagedShipment;
  canPrepare: boolean;
  canOperate: boolean;
  mode?: ShipmentProvider;
  observedAt: number;
}) {
  const [manual, setManual] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<ShipmentStatus | null>(null);
  const [sellerCancelOpen, setSellerCancelOpen] = useState(false);
  const [sellerCancelReason, setSellerCancelReason] = useState('');
  const cache = useQueryClient();
  const refresh = (cancelled = false) => {
    const refreshes = [
      cache.invalidateQueries({ queryKey: ['manage-shipments'] }),
      cache.invalidateQueries({ queryKey: ordersKey }),
      cache.invalidateQueries({ queryKey: ['manage-payments'] }),
    ];
    if (cancelled) {
      refreshes.push(
        cache.invalidateQueries({ queryKey: greenPointKey }),
        cache.invalidateQueries({ queryKey: refundsKey }),
        cache.invalidateQueries({ queryKey: ['products'] }),
      );
    }
    return Promise.all(refreshes);
  };
  const update = useMutation({
    mutationFn: ({
      status,
      source,
      note,
    }: {
      status: ShipmentStatus;
      source: UpdateSource;
      note: string;
    }) =>
      shipmentApi.update(shipment.id, shipment.status, status, source === 'MANUAL', note),
    onSuccess: (_, { status, source }) => {
      setManual(false);
      if (status === 'CANCELLED' && source === 'SELLER') toast.success('Đã hủy đơn con.');
    },
    onError: (error, { status, source }) => {
      const responseStatus = isAxiosError(error) ? error.response?.status : undefined;
      if (
        status === 'CANCELLED' && source === 'SELLER' && (responseStatus === 404 || responseStatus === 409)
      ) {
        toast.error(getApiErrorMessage(error));
      }
    },
    onSettled: (data) => refresh(data?.status === 'CANCELLED'),
  });
  const fallback = useMutation({
    mutationFn: (note: string) => shipmentApi.fallbackToSimulation(shipment.id, note),
    onMutate: () => update.reset(),
    onSettled: () => refresh(),
  });
  const dispatch = useMutation({
    mutationFn: () => shipmentApi.dispatch(shipment.id),
    onMutate: () => update.reset(),
    onSettled: () => refresh(),
  });
  const processing = shipment.status === 'PROCESSING';
  const tracking = shipment.shipment;
  const isAhamove = tracking?.provider === 'AHAMOVE_STAGING';
  const canSellerCancel = canPrepare && processing && !isAhamove;
  const isLookup =
    tracking?.dispatchStatus === 'UNKNOWN' ||
    (tracking?.dispatchStatus === 'CREATING' &&
      !!tracking.dispatchStartedAt &&
      observedAt - Date.parse(tracking.dispatchStartedAt) >= lookupDelayMs);
  const recreationsLeft = ahamoveRecreationsLeft(shipment.history);
  const recreationsExhausted =
    isAhamove &&
    shipment.status === 'READY' &&
    tracking.dispatchStatus === 'FAILED' &&
    recreationsLeft === 0;
  const canDispatch =
    isAhamove &&
    mode === 'AHAMOVE_STAGING' &&
    shipment.status === 'READY' &&
    (canPrepare || canOperate) &&
    !recreationsExhausted &&
    (tracking.dispatchStatus === 'PENDING' || tracking.dispatchStatus === 'FAILED' || isLookup);
  const canFallback = canOperate && ahamoveFallbackOpen(shipment, observedAt);
  const attemptsExhausted = shipment.attemptCount >= maxDeliveryAttempts;
  const possible = (
    !isAhamove && (canOperate || (canPrepare && processing))
      ? (transitions[shipment.status] ?? [])
      : []
  ).filter((status) => !(attemptsExhausted && shipment.status === 'DELIVERY_FAILED' && status === 'IN_TRANSIT'));
  const chosenStatus =
    selectedStatus && possible.includes(selectedStatus) ? selectedStatus : possible[0];
  const cancelling = chosenStatus === 'CANCELLED';
  const source: UpdateSource = canOperate
    ? processing || manual
      ? 'MANUAL'
      : 'SIMULATION'
    : 'SELLER';
  const { masterOrder } = shipment;
  const isGreenShipping = shipment.shippingMethod === 'GREEN';

  function submitFallback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get('note') ?? '').trim();
    if (note) fallback.mutate(note);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const status = (canOperate ? fields.get('status') : 'READY') as ShipmentStatus;
    if (possible.includes(status))
      update.mutate({ status, source, note: String(fields.get('note') ?? '') });
  }

  function submitSellerCancellation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = sellerCancelReason.trim();
    if (canSellerCancel && note && !update.isPending && !update.isSuccess) {
      update.mutate({ status: 'CANCELLED', source: 'SELLER', note });
    }
  }

  return (
    <details className={panel}>
      <summary className="cursor-pointer">
        <span className="ml-2 inline-flex max-w-[calc(100%_-_1.5rem)] flex-wrap items-center gap-x-3 gap-y-2 align-middle">
          <strong>
            {shipment.shopName} · {orderCode(masterOrder.id)}
          </strong>
          <StatusBadge
            label={shipmentStatusLabel(shipment.status, tracking?.provider)}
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
          {isAhamove && <StatusBadge label="Ahamove Staging" tone="blue" />}
          <p className="break-words">{shipmentTrackingLabel(tracking, shipment.history)}</p>
          <p>
            Người nhận {masterOrder.recipientName} · {masterOrder.phone}
          </p>
          <p>
            {masterOrder.addressLine}, {masterOrder.ward}, {masterOrder.province}
          </p>
          <p>{shipment.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ')}</p>
          {shipment.packagingOption ? (
            <p className={shipment.packagingOption.isEco ? 'font-medium text-primary-900' : ''}>
              Bao bì khách chọn: {shipment.packagingOption.name}
              {shipment.packagingOption.isEco ? ' (bao bì xanh)' : ''}
            </p>
          ) : (
            shipment.ecoPackaging && <p className="text-primary-900">Yêu cầu đóng gói xanh</p>
          )}
          {shipment.attemptCount > 0 && (
            <p className={attemptsExhausted ? 'font-medium text-red-800' : 'text-amber-800'}>
              Giao thất bại {shipment.attemptCount}/{maxDeliveryAttempts} lần
              {attemptsExhausted && shipment.status === 'DELIVERY_FAILED'
                ? ' — hết lượt giao lại, chỉ còn hủy và hoàn hàng về shop.'
                : ''}
            </p>
          )}
          {masterOrder.payment.method === 'COD' && (
            <p>
              {isAhamove
                ? 'COD dự kiến cho đơn thử nghiệm'
                : codShipmentLabel(
                    shipment.status,
                    shipment.grandTotal,
                    masterOrder.payment.codReconciledAt,
                  )}{' '}
              · {money(shipment.grandTotal)}
            </p>
          )}
          {canDispatch && (
            <Button
              onClick={() => dispatch.mutate()}
              isLoading={dispatch.isPending}
              disabled={update.isPending || fallback.isPending}
            >
              {isLookup
                ? 'Tra cứu vận đơn Ahamove'
                : tracking.dispatchStatus === 'FAILED'
                  ? `Tạo lại vận đơn Ahamove${recreationsLeft === null ? '' : ` (còn ${recreationsLeft}/${maxAhamoveRecreations} lần)`}`
                  : 'Gửi vận đơn đến Ahamove'}
            </Button>
          )}
          {recreationsExhausted && !canFallback && (
            <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
              Ahamove liên tục hủy vận đơn, đã hết {maxAhamoveRecreations} lần tạo lại. Admin hoặc
              Staff sẽ chuyển đơn này sang cách giao khác.
            </p>
          )}
          {canFallback && (
            <form
              className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3"
              onSubmit={submitFallback}
            >
              <p className="text-amber-900">
                {shipment.status === 'DELIVERY_FAILED'
                  ? 'Ahamove báo giao thất bại. Có thể giao lại bằng trình mô phỏng.'
                  : tracking?.dispatchStatus === 'FAILED'
                    ? recreationsExhausted
                      ? `Ahamove liên tục hủy vận đơn, đã hết ${maxAhamoveRecreations} lần tạo lại.`
                      : ahamoveCancelled(tracking)
                        ? 'Ahamove đã hủy vận đơn trước khi lấy hàng. Có thể tạo lại vận đơn ở trên.'
                        : 'Ahamove không tạo được vận đơn.'
                    : 'Vận đơn Ahamove không có cập nhật mới quá 1 giờ.'}{' '}
                Có thể chuyển đơn này sang giao mô phỏng. Thao tác được ghi là cập nhật ngoại lệ.
              </p>
              <Input label="Lý do chuyển sang giao mô phỏng" name="note" maxLength={300} required />
              <Button type="submit" isLoading={fallback.isPending} disabled={dispatch.isPending}>
                Chuyển sang giao mô phỏng
              </Button>
            </form>
          )}
          <ErrorMessage error={fallback.error ?? dispatch.error ?? update.error} />
          <ShipmentTimeline history={shipment.history} />
        </div>
        {canSellerCancel && sellerCancelOpen ? (
          <form
            className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-3"
            onSubmit={submitSellerCancellation}
          >
            <p className="text-sm text-red-900">
              Hàng sẽ được hoàn kho và Điểm xanh đã dùng sẽ được hoàn lại.
              {Number(shipment.grandTotal) > 0 && (
                masterOrder.payment.method === 'COD'
                  ? ' Số tiền COD phải thu sẽ được điều chỉnh.'
                  : ' Yêu cầu hoàn tiền sẽ chờ quản trị viên xử lý.'
              )}
            </p>
            <Textarea
              label="Lý do hủy hiển thị cho người mua"
              required
              maxLength={500}
              rows={3}
              disabled={update.isPending}
              value={sellerCancelReason}
              onChange={(event) => setSellerCancelReason(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                variant="danger"
                isLoading={update.isPending}
                disabled={!sellerCancelReason.trim() || update.isSuccess}
              >
                Xác nhận hủy đơn con
              </Button>
              <Button
                variant="ghost"
                disabled={update.isPending || update.isSuccess}
                onClick={() => {
                  update.reset();
                  setSellerCancelOpen(false);
                  setSellerCancelReason('');
                }}
              >
                Giữ đơn
              </Button>
            </div>
          </form>
        ) : possible.length > 0 && (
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
                    value={chosenStatus}
                    onChange={(event) => setSelectedStatus(event.target.value as ShipmentStatus)}
                    className="mt-1 block w-full rounded-lg border border-gray-300 bg-white p-2"
                  >
                    {possible.map((status) => (
                      <option key={status} value={status}>
                        {status === 'CANCELLED'
                          ? 'Hủy và hoàn hàng về shop'
                          : shipment.status === 'DELIVERY_FAILED' && status === 'IN_TRANSIT'
                            ? `Giao lại (lần ${shipment.attemptCount + 1}/${maxDeliveryAttempts})`
                            : shipmentLabels[status]}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {cancelling && (
              <p className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
                Đơn con sẽ bị hủy: hoàn kho, hoàn Điểm xanh đã dùng; đơn đã trả online sinh yêu cầu hoàn tiền.
              </p>
            )}
            <Input
              label={
                cancelling
                  ? 'Lý do hủy hiển thị cho người mua'
                  : source === 'MANUAL'
                    ? 'Lý do ngoại lệ hiển thị cho người mua'
                    : 'Ghi chú cho người mua'
              }
              name="note"
              maxLength={500}
              required={source === 'MANUAL' || cancelling}
            />
            <div className="flex flex-wrap gap-2">
              <Button className="bg-primary-900" type="submit" isLoading={update.isPending}>
                {source === 'SELLER'
                  ? 'Sẵn sàng giao và tạo vận đơn'
                  : cancelling
                    ? 'Hủy và hoàn hàng về shop'
                    : source === 'MANUAL'
                      ? 'Lưu cập nhật ngoại lệ'
                      : 'Mô phỏng mốc giao hàng'}
              </Button>
              {canSellerCancel && (
                <Button
                  variant="outline"
                  disabled={update.isPending}
                  onClick={() => {
                    update.reset();
                    setSellerCancelOpen(true);
                  }}
                >
                  Hủy đơn con
                </Button>
              )}
            </div>
          </form>
        )}
      </div>
    </details>
  );
}
