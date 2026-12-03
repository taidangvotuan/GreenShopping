'use client';

import { forwardRef, useId, type SelectHTMLAttributes } from 'react';
import { cn } from '../../utils/cn.util';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  hint?: string;
}

/** <select> gốc của trình duyệt (truy cập bàn phím đầy đủ) có nhãn và thông báo lỗi. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, error, hint, id, className, required, children, ...props },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-semibold text-gray-900">
          {label}
          {required && <span className="ml-1">*</span>}
        </label>
      )}
      <select
        ref={ref}
        id={inputId}
        aria-invalid={!!error || undefined}
        aria-describedby={describedBy}
        required={required}
        className={cn(
          'h-11 w-full rounded-lg border bg-white px-3 text-sm text-gray-900 focus:outline-none focus:ring-2',
          error
            ? 'border-red-500 focus:border-red-500 focus:ring-red-200'
            : 'border-gray-300 focus:border-primary-900 focus:ring-primary-100',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      {error ? (
        <p id={`${inputId}-error`} role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-xs text-gray-600">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
