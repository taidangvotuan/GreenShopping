'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { ShopIcon } from '../../../shared/components/ui/shop-icon';
import { useDebounce } from '../../../shared/hooks/use-debounce';
import { useCurrentUser } from '../../auth-user';
import { greenPointApi, greenPointKey } from '../../green-coins/services/green-point-api';
import { PromotionCodeInput } from '../../promotion/components/promotion-code-input';
import { promotionsKey } from '../../promotion/services/promotion-api';
import {
  CarbonFootprintCard,
  CarbonSummaryCard,
} from '../../shipment-carbon/components/carbon-footprint-card';
import { restoreCheckoutChoices, type RestoredChoices } from '../checkout-retry';
import { cartKey } from '../services/cart-api';
import { checkoutApi, quoteKey } from '../services/checkout-api';
import { orderApi, ordersKey } from '../services/order-api';
import { packagingApi, packagingKey } from '../services/packaging-api';
import { shippingMethodLabels } from '../shipping-methods';
import type {
  CheckoutInput,
  DeliveryAddress,
  Discounts,
  PackagingOption,
  PackagingSelection,
  PaymentMethod,
  QuoteInput,
  ShippingMethod,
  ShippingSelection,
} from '../types';
import { money, panel, PurchaseSteps, Summary } from './checkout-summary';
import { EcoPackagingSelector } from './eco-packaging-selector';
import { ShippingMethodSelector } from './shipping-method-selector';

const paymentDetails: Record<PaymentMethod, { title: string; description: string }> = {
  VNPAY: {
    title: 'VNPAY Sandbox',
    description: 'Thanh toán thử trên VNPAY bằng thẻ kiểm thử.',
  },
  MOCK: {
    title: 'Thanh toán trực tuyến mô phỏng',
    description: 'Hoàn tất trong 15 phút kể từ khi đặt hàng.',
  },
  COD: {
    title: 'Thanh toán khi nhận hàng (COD)',
    description: 'Thanh toán theo từng đơn giao đến.',
  },
};

const addressesKey = ['shopping', 'addresses'] as const;

interface CheckoutFormProps {
  source: QuoteInput;
  initialDiscounts: Discounts;
  initialShippingSelections: ShippingSelection[];
}

/**
 * GS-05: "Thanh toán lại" mở checkout kèm mã đơn trước. Đọc đơn đó bằng API đơn hàng của tài khoản để khôi phục
 * địa chỉ (kể cả địa chỉ nhập tay) và bao bì; không đọc được thì để khách chọn lại rõ ràng.
 */
export function CheckoutForm({ retryOrderId, ...props }: CheckoutFormProps & { retryOrderId?: string }) {
  const retrying = !!retryOrderId;
  const previous = useQuery({
    queryKey: [...ordersKey, retryOrderId],
    queryFn: () => orderApi.get(retryOrderId!),
    enabled: retrying,
    retry: false,
  });
  const addresses = useQuery({ queryKey: addressesKey, queryFn: checkoutApi.addresses, enabled: retrying });
  const packaging = useQuery({
    queryKey: packagingKey,
    queryFn: packagingApi.list,
    staleTime: 300_000,
    enabled: retrying,
  });
  if (!retrying) return <CheckoutFields {...props} />;
  if (previous.isPending || addresses.isPending || packaging.isPending) {
    return <p role="status">Đang khôi phục địa chỉ và bao bì của đơn trước…</p>;
  }
  const restored =
    previous.data && addresses.data && packaging.data
      ? restoreCheckoutChoices(previous.data, addresses.data, packaging.data)
      : null;
  return <CheckoutFields {...props} restored={restored} restoreFailed={!restored} />;
}

function CheckoutFields({
  source,
  initialDiscounts,
  initialShippingSelections,
  restored = null,
  restoreFailed = false,
}: CheckoutFormProps & { restored?: RestoredChoices | null; restoreFailed?: boolean }) {
  const { user } = useCurrentUser();
  const [discounts, setDiscounts] = useState(initialDiscounts);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethod | null>(null);
  const [shippingSelections, setShippingSelections] = useState(initialShippingSelections);
  const [packagingSelections, setPackagingSelections] = useState<PackagingSelection[]>(
    restored?.packagingSelections ?? [],
  );
  // '' = "Nhập địa chỉ khác": địa chỉ nhập tay của đơn trước, hoặc buộc chọn lại khi không khôi phục được.
  const [selectedAddress, setSelectedAddress] = useState<string | null>(
    restored?.addressId ?? (restoreFailed ? '' : null),
  );
  const [addressVersion, setAddressVersion] = useState(0);
  /** Tỉnh khách đang gõ (null = dùng tỉnh của địa chỉ đã lưu) — chỉ để ước lượng quãng đường khi báo giá CO2e. */
  const [provinceInput, setProvinceInput] = useState<string | null>(null);
  const request = useRef<{ payload: string; id: string } | null>(null);
  const cache = useQueryClient();
  const router = useRouter();
  const addresses = useQuery({
    queryKey: addressesKey,
    queryFn: checkoutApi.addresses,
  });
  const packagingOptions = useQuery({ queryKey: packagingKey, queryFn: packagingApi.list, staleTime: 300_000 });
  const pointRule = useQuery({
    queryKey: [...greenPointKey, 'active-rule'],
    queryFn: greenPointApi.activeRule,
    staleTime: 300_000,
  });
  const savedId = selectedAddress ?? addresses.data?.[0]?.id ?? '';
  const saved = addresses.data?.find((address) => address.id === savedId);
  const addressDefaults: DeliveryAddress | undefined =
    saved ?? (savedId === '' ? (restored?.manualAddress ?? undefined) : undefined);
  const province = useDebounce((provinceInput ?? addressDefaults?.province ?? '').trim(), 400);
  const input = {
    ...source,
    ...discounts,
    shippingSelections: shippingSelections.length ? shippingSelections : undefined,
    packagingSelections: packagingSelections.length ? packagingSelections : undefined,
    province: province || undefined,
  };
  const quote = useQuery({
    queryKey: [...quoteKey, input],
    queryFn: () => checkoutApi.quote(input),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: discounts.voucherCode ? 'always' : false,
    refetchOnMount: discounts.voucherCode ? 'always' : true,
    retry: false,
  });
  const order = useMutation({
    mutationFn: (body: CheckoutInput) => checkoutApi.place(body),
    onSuccess: async ({ id }) => {
      router.push(`/checkout/result?order=${id}`);
      await Promise.all([
        cache.invalidateQueries({ queryKey: cartKey }),
        cache.invalidateQueries({ queryKey: ordersKey }),
        cache.invalidateQueries({ queryKey: quoteKey, refetchType: 'none' }),
        cache.invalidateQueries({ queryKey: promotionsKey, refetchType: 'none' }),
        cache.invalidateQueries({ queryKey: ['products'] }),
      ]);
    },
    onError: () => {
      void quote.refetch();
      void cache.invalidateQueries({ queryKey: promotionsKey });
    },
  });
  const totals = quote.data;
  const paymentMethods = totals?.paymentMethods ?? [];
  const paymentMethod =
    selectedPaymentMethod && paymentMethods.includes(selectedPaymentMethod)
      ? selectedPaymentMethod
      : paymentMethods[0];
  const valid =
    !!totals &&
    !!paymentMethod &&
    !quote.isFetching &&
    !quote.isPlaceholderData &&
    !quote.isError &&
    !totals.promotionError &&
    !totals.pointsError;
  const back = source.buyNow ? `/products/${source.buyNow.productId}` : '/cart';

  function selectShipping(shopId: string, method: ShippingMethod) {
    setShippingSelections((selections) => {
      const next = selections.filter((selection) => selection.shopId !== shopId);
      if (method !== 'STANDARD') next.push({ shopId, method });
      return next.sort((left, right) => left.shopId.localeCompare(right.shopId));
    });
  }

  function selectPackaging(shopId: string, option: PackagingOption) {
    setPackagingSelections((selections) => {
      const next = selections.filter((selection) => selection.shopId !== shopId);
      if (!option.isDefault) next.push({ shopId, packagingOptionId: option.id });
      return next.sort((left, right) => left.shopId.localeCompare(right.shopId));
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || !totals || !paymentMethod || order.isPending) return;
    const form = new FormData(event.currentTarget);
    const field = (key: string) => String(form.get(key) ?? '').trim();
    // Báo giá có thể chuyển lô hàng sang giao tiêu chuẩn khi khối lượng thay đổi.
    const quotedShipping = totals.shops
      .filter((shop) => shop.shippingMethod !== 'STANDARD')
      .map((shop) => ({ shopId: shop.shopId, method: shop.shippingMethod }))
      .sort((left, right) => left.shopId.localeCompare(right.shopId));
    const body = {
      ...input,
      shippingSelections: quotedShipping.length ? quotedShipping : undefined,
      paymentMethod,
      expectedTotal: totals.grandTotal,
      address: {
        recipientName: field('recipientName'),
        phone: field('phone'),
        province: field('province'),
        ward: field('ward'),
        addressLine: field('addressLine'),
      },
    };
    const payload = JSON.stringify(body);
    if (request.current?.payload !== payload)
      request.current = { payload, id: crypto.randomUUID() };
    order.mutate({ ...body, requestId: request.current.id });
  }

  return (
    <div className="space-y-5">
      <Link href={back} className="text-sm font-semibold text-primary-900">
        ← {source.buyNow ? 'Quay lại sản phẩm' : 'Quay lại giỏ hàng'}
      </Link>
      <header>
        <h1 className="text-3xl font-bold">Thanh toán</h1>
      </header>
      <PurchaseSteps step={1} />
      {restoreFailed && (
        <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          Không khôi phục được địa chỉ và bao bì của đơn trước. Hãy chọn lại địa chỉ nhận hàng và bao bì trước khi
          đặt hàng.
        </p>
      )}
      {!!restored?.droppedPackaging.length && (
        <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          Bao bì đã chọn ở đơn trước của {restored.droppedPackaging.join(', ')} không còn áp dụng. Hãy chọn lại bao bì.
        </p>
      )}
      <ErrorMessage error={quote.error} />
      {quote.isError && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void quote.refetch()}>
            Tính lại tổng tiền
          </Button>
          {shippingSelections.length > 0 && (
            <Button variant="ghost" onClick={() => setShippingSelections([])}>
              Đặt lại giao hàng tiêu chuẩn
            </Button>
          )}
          {packagingSelections.length > 0 && (
            <Button variant="ghost" onClick={() => setPackagingSelections([])}>
              Đặt lại bao bì mặc định
            </Button>
          )}
        </div>
      )}
      {quote.isPending && <p role="status">Đang tính tổng tiền…</p>}
      <form
        onSubmit={submit}
        className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
      >
        <div className="space-y-5">
          <section className={`${panel} space-y-4`}>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <ShopIcon name="pin" /> Địa chỉ nhận hàng
            </h2>
            {!!addresses.data?.length && (
              <label className="block text-sm">
                Địa chỉ đã lưu
                <select
                  className="mt-1 block w-full rounded-lg border border-gray-300 bg-white p-2"
                  value={savedId}
                  onChange={(event) => {
                    setSelectedAddress(event.target.value);
                    setAddressVersion((value) => value + 1);
                    setProvinceInput(null);
                  }}
                >
                  <option value="">Nhập địa chỉ khác</option>
                  {addresses.data.map((address) => (
                    <option key={address.id} value={address.id}>
                      {address.recipientName} · {address.addressLine}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <AddressFields
              key={`${addressVersion}-${savedId}-${user?.userId ?? ''}`}
              saved={addressDefaults}
              name={user?.fullName}
              phone={user?.phone ?? undefined}
              onProvinceChange={setProvinceInput}
            />
          </section>
          {totals?.shops.map((shop) => (
            <section key={shop.shopId} className={`${panel} space-y-4`}>
              <h2 className="flex justify-between gap-3 font-semibold">
                <span>{shop.shopName}</span>
                <span>{money(shop.subtotal)}</span>
              </h2>
              {shop.items.map((item) => (
                <div
                  key={item.productId}
                  className="flex items-center gap-3 border-t border-gray-100 pt-3"
                >
                  {item.imageUrl && (
                    <img src={item.imageUrl} alt="" className="size-14 rounded-lg object-cover" />
                  )}
                  <div className="flex-1">
                    <p className="font-medium">{item.name}</p>
                    <p className="text-sm text-gray-600">Số lượng {item.quantity}</p>
                  </div>
                  <strong className="text-sm">{money(item.unitPrice * item.quantity)}</strong>
                </div>
              ))}
              <ShippingMethodSelector
                shopId={shop.shopId}
                shopName={shop.shopName}
                method={
                  quote.isPlaceholderData
                    ? (shippingSelections.find((item) => item.shopId === shop.shopId)?.method ??
                      'STANDARD')
                    : shop.shippingMethod
                }
                options={shop.shippingOptions}
                weightGrams={shop.shipmentWeightGrams}
                greenUnavailableReason={shop.greenShippingUnavailableReason}
                disabled={order.isPending}
                onChange={(method) => selectShipping(shop.shopId, method)}
              />
              <EcoPackagingSelector
                shopId={shop.shopId}
                shopName={shop.shopName}
                options={packagingOptions.data ?? []}
                selectedId={
                  quote.isPlaceholderData
                    ? (packagingSelections.find((item) => item.shopId === shop.shopId)?.packagingOptionId ??
                      null)
                    : shop.packagingOptionId
                }
                ecoBonus={pointRule.data?.ecoPackagingBonus}
                disabled={order.isPending}
                onChange={(option) => selectPackaging(shop.shopId, option)}
              />
              {shop.carbon && <CarbonFootprintCard carbon={shop.carbon} />}
            </section>
          ))}
          <PromotionCodeInput
            discounts={discounts}
            onChange={setDiscounts}
            quote={quote.isPlaceholderData ? undefined : totals}
            updating={quote.isFetching}
          />
          <fieldset className={`${panel} space-y-3`}>
            <h2 className="text-lg font-semibold" id="payment-heading">
              Phương thức thanh toán
            </h2>
            {quote.isPending && <p role="status">Đang tải phương thức thanh toán…</p>}
            {quote.isSuccess && !paymentMethods.length && (
              <p role="status">Không có phương thức thanh toán khả dụng.</p>
            )}
            <div role="radiogroup" aria-labelledby="payment-heading" className="space-y-3">
              {paymentMethods.map((method) => (
                <label
                  key={method}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${paymentMethod === method ? 'border-primary-600 bg-primary-100' : 'border-gray-200'}`}
                >
                  <input
                    type="radio"
                    name="payment"
                    className="mt-1 accent-primary-800"
                    checked={paymentMethod === method}
                    disabled={order.isPending}
                    onChange={() => setSelectedPaymentMethod(method)}
                  />
                  <span>
                    <span className="block text-sm font-semibold">{paymentDetails[method].title}</span>
                    <span className="text-xs text-gray-600">{paymentDetails[method].description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-4">
          <ErrorMessage error={order.error} />
          {totals && (
            <>
              <Summary title="Tóm tắt đơn hàng" totals={totals} code={totals.voucherCode}>
                <Button
                  type="submit"
                  fullWidth
                  className="bg-primary-900"
                  isLoading={order.isPending}
                  disabled={!valid}
                >
                  {quote.isFetching
                    ? 'Đang cập nhật tổng tiền…'
                    : `Đặt hàng · ${money(totals.grandTotal)}`}
                </Button>
              </Summary>
              {totals.carbon && (
                <CarbonSummaryCard totals={totals.carbon} estimatedPoints={totals.estimatedPoints} />
              )}
              <section className="space-y-2 rounded-xl bg-primary-100 p-5 text-sm">
                <h2 className="font-semibold">Thanh toán theo cửa hàng</h2>
                {totals.shops.map((shop) => (
                  <p key={shop.shopId} className="flex justify-between gap-2">
                    <span className="min-w-0">
                      {shop.shopName}
                      <span className="block text-xs text-gray-700">
                        {shippingMethodLabels[shop.shippingMethod]}
                      </span>
                    </span>
                    <strong className="shrink-0 tabular-nums">{money(shop.grandTotal)}</strong>
                  </p>
                ))}
              </section>
            </>
          )}
        </aside>
      </form>
    </div>
  );
}

function AddressFields({
  saved,
  name,
  phone,
  onProvinceChange,
}: {
  saved?: DeliveryAddress;
  name?: string;
  phone?: string;
  onProvinceChange: (province: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Input
        required
        name="recipientName"
        label="Người nhận"
        autoComplete="shipping name"
        minLength={2}
        maxLength={150}
        defaultValue={saved?.recipientName ?? name}
      />
      <Input
        required
        name="phone"
        label="Số điện thoại"
        type="tel"
        autoComplete="shipping tel"
        pattern={'0[0-9]{9}|\\+84[0-9]{9}'}
        defaultValue={saved?.phone ?? phone}
      />
      <Input
        required
        name="province"
        label="Tỉnh / Thành phố"
        maxLength={100}
        defaultValue={saved?.province}
        hint="Dùng để ước lượng quãng đường và CO2e của đơn."
        onChange={(event) => onProvinceChange(event.target.value)}
      />
      <Input required name="ward" label="Phường / Xã" maxLength={100} defaultValue={saved?.ward} />
      <div className="sm:col-span-2">
        <Input
          required
          name="addressLine"
          label="Số nhà, tên đường"
          autoComplete="shipping street-address"
          minLength={2}
          maxLength={255}
          defaultValue={saved?.addressLine}
        />
      </div>
    </div>
  );
}
