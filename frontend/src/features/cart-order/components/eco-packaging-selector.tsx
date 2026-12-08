import { Recycle } from 'lucide-react';
import { cn } from '../../../shared/utils/cn.util';
import { formatCo2 } from '../../shipment-carbon/carbon-format';
import type { PackagingOption } from '../types';

/** Eco-Packaging: chọn 1 trong các loại bao bì cho từng shop; bao bì xanh giảm CO2e và được thưởng Green Coins. */
export function EcoPackagingSelector({
  shopId,
  shopName,
  options,
  selectedId,
  ecoBonus,
  disabled,
  onChange,
}: {
  shopId: string;
  shopName: string;
  options: PackagingOption[];
  selectedId: string | null;
  /** Điểm thưởng khi chọn bao bì xanh (quy tắc tích điểm đang áp dụng). */
  ecoBonus?: number;
  disabled: boolean;
  onChange: (option: PackagingOption) => void;
}) {
  if (!options.length) return null;
  const current = selectedId ?? options.find((option) => option.isDefault)?.id ?? options[0].id;
  return (
    <fieldset disabled={disabled} className="min-w-0 border-t border-gray-100 pt-3">
      <legend className="float-left mb-2 flex w-full items-center gap-2 text-sm font-semibold">
        <Recycle className="size-4 text-primary-800" aria-hidden />
        Bao bì<span className="sr-only"> của {shopName}</span>
      </legend>
      <div className="clear-both grid gap-2 sm:grid-cols-3">
        {options.map((option) => (
          <label
            key={option.id}
            className={cn(
              'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm transition-colors',
              'focus-within:ring-2 focus-within:ring-primary-600 focus-within:ring-offset-2',
              current === option.id
                ? 'border-primary-700 bg-primary-50 text-primary-900'
                : 'border-gray-300 hover:border-primary-700',
              disabled && 'cursor-default',
            )}
          >
            <input
              type="radio"
              name={`packaging-${shopId}`}
              value={option.id}
              checked={current === option.id}
              onChange={() => onChange(option)}
              className="mt-0.5 size-4 shrink-0 accent-primary-800"
            />
            <span className="min-w-0">
              <span className="block font-semibold">{option.name}</span>
              <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-gray-700">
                <span className="tabular-nums">{formatCo2(option.emissionGrams)}/kiện</span>
                {option.isEco && (
                  <span className="font-medium text-primary-800">
                    Bao bì xanh{ecoBonus ? ` · +${ecoBonus} điểm` : ''}
                  </span>
                )}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
