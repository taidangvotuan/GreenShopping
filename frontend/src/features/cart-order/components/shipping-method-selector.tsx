import { cn } from '../../../shared/utils/cn.util';
import { shippingMethodLabels } from '../shipping-methods';
import type { ShippingMethod, ShippingOption } from '../types';
import { money } from './checkout-summary';

export function ShippingMethodSelector({
  shopId,
  shopName,
  method,
  options,
  disabled,
  onChange,
}: {
  shopId: string;
  shopName: string;
  method: ShippingMethod;
  options: ShippingOption[];
  disabled: boolean;
  onChange: (method: ShippingMethod) => void;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0 border-t border-gray-100 pt-3">
      <legend className="float-left mb-2 w-full text-sm font-semibold">
        Hình thức giao hàng<span className="sr-only"> của {shopName}</span>
      </legend>
      <div className="clear-both grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.method}
            className={cn(
              'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm transition-colors',
              'focus-within:ring-2 focus-within:ring-primary-600 focus-within:ring-offset-2',
              method === option.method
                ? 'border-primary-700 bg-primary-50 text-primary-900'
                : 'border-gray-300 hover:border-primary-700',
              disabled && 'cursor-default',
            )}
          >
            <input
              type="radio"
              name={`shipping-${shopId}`}
              value={option.method}
              checked={method === option.method}
              onChange={() => onChange(option.method)}
              className="mt-0.5 size-4 shrink-0 accent-primary-800"
            />
            <span className="min-w-0">
              <span className="block font-semibold">{shippingMethodLabels[option.method]}</span>
              <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-gray-700">
                <span className="font-medium tabular-nums">{money(option.shippingFee)}</span>
                {option.method === 'GREEN' && <span>Mô phỏng</span>}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
