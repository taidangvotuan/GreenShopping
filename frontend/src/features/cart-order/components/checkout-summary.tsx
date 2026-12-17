import type { ReactNode } from 'react';
import { formatVnd } from '../../../shared/utils/currency.util';
import { formatDateTime } from '../../../shared/utils/date.util';
import { codAmounts, type CodAmounts } from '../cod-amounts';
import type { Totals } from '../types';

export const money = formatVnd;

/** "dd/mm/yyyy HH:mm" theo giờ Việt Nam (giữ tên cũ vì nhiều màn hình đang import). */
export const dateTime = (time: string) => formatDateTime(time);

export const panel = 'rounded-xl border border-gray-200 bg-white p-5';
export const primaryLink =
  'inline-flex min-h-10 items-center justify-center rounded-lg bg-primary-900 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-800';
export const secondaryLink =
  'inline-flex min-h-10 items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-primary-900 hover:bg-primary-50';

export function Summary({
  totals,
  title,
  code,
  cod,
  children,
}: {
  totals: Totals;
  title: string;
  code?: string | null;
  /** GS-02: đơn COD đã hủy một phần → thay dòng "Tổng thanh toán" bằng tổng ban đầu, phần đã hủy, số còn phải thu. */
  cod?: CodAmounts | null;
  children?: ReactNode;
}) {
  const rows: [string, number | string][] = [
    ['Tiền hàng', totals.subtotal],
    ['Phí giao', totals.shippingFee],
  ];
  if (Number(totals.voucherDiscount))
    rows.push([`Voucher ${code ?? ''}`.trim(), -Number(totals.voucherDiscount)]);
  if (Number(totals.pointDiscount)) rows.push(['Điểm xanh', -Number(totals.pointDiscount)]);
  return (
    <section className={panel} aria-live="polite">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      <dl className="space-y-3 border-y border-gray-200 py-4 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <dt className="text-gray-600">{label}</dt>
            <dd className="shrink-0 tabular-nums">{money(value)}</dd>
          </div>
        ))}
      </dl>
      {cod ? (
        <div className="py-4">
          <dl className="space-y-3 text-sm">
            {(
              [
                ['Tổng ban đầu', cod.original],
                ['Phần đã hủy', -cod.cancelled],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <dt className="text-gray-600">{label}</dt>
                <dd className="shrink-0 tabular-nums">{money(value)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm font-semibold">{cod.remainingLabel}</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{money(cod.remaining)}</p>
        </div>
      ) : (
        <div className="py-4">
          <p className="text-sm font-semibold">Tổng thanh toán</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{money(totals.grandTotal)}</p>
        </div>
      )}
      {children}
    </section>
  );
}

/** Tổng tiền ở danh sách đơn. GS-02: đơn COD đã hủy một phần → ba dòng như ở chi tiết đơn. */
export function OrderAmount({ order }: { order: Parameters<typeof codAmounts>[0] }) {
  const cod = codAmounts(order);
  if (!cod) return <strong>{money(order.grandTotal)}</strong>;
  return (
    <span className="inline-flex flex-col align-top text-xs font-normal text-gray-600">
      <span>
        Tổng ban đầu <span className="tabular-nums">{money(cod.original)}</span>
      </span>
      <span>
        Phần đã hủy <span className="tabular-nums">{money(-cod.cancelled)}</span>
      </span>
      <span className="text-sm text-gray-900">
        {cod.remainingLabel} <strong className="tabular-nums">{money(cod.remaining)}</strong>
      </span>
    </span>
  );
}

export function PurchaseSteps({ step }: { step: number }) {
  return (
    <ol className="grid grid-cols-3 gap-2 text-center text-sm text-gray-600" aria-label="Tiến trình đặt hàng">
      {['Giỏ hàng', 'Thanh toán', 'Hoàn tất'].map((name, index) => (
        <li
          key={name}
          aria-current={index === step ? 'step' : undefined}
          className={`flex flex-col items-center gap-2 sm:flex-row sm:justify-center ${step === index ? 'font-semibold text-primary-900' : ''}`}
        >
          <span className={`inline-grid size-8 shrink-0 place-items-center rounded-full border ${step === index ? 'border-primary-900 bg-primary-900 text-white' : ''}`}>
            {index + 1}
          </span>
          {name}
        </li>
      ))}
    </ol>
  );
}
