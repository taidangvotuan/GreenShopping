'use client';

import { CalendarDays } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type ClipboardEvent } from 'react';
import { cn } from '../../utils/cn.util';

/**
 * Ô nhập ngày theo định dạng Việt Nam "dd/mm/yyyy" (ngày trước, tháng giữa, năm sau; năm đúng 4 chữ số) — dùng thay
 * <input type="date"> vốn hiển thị theo ngôn ngữ trình duyệt (thường mm/dd/yyyy) và cho gõ năm 5–6 chữ số.
 *  - Chỉ nhận chữ số, tự chèn "/" (và khoảng trắng, ":" khi có giờ); nút lịch mở bộ chọn ngày của trình duyệt.
 *  - Giá trị trao đổi với form là chuẩn ISO để schema/API giữ nguyên: "yyyy-mm-dd" (withTime: "yyyy-mm-ddTHH:mm").
 *    Ô trống → ""; gõ chưa đủ / ngày không có thật → trả nguyên chuỗi đã gõ để schema báo lỗi.
 *  - Form điều khiển (react-hook-form Controller): truyền value + onChange. Form gửi bằng FormData: truyền name +
 *    defaultValue, giá trị ISO nằm trong input ẩn cùng name.
 */
export interface DateInputProps {
  label?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  /** Có thêm giờ:phút ("dd/mm/yyyy HH:mm") */
  withTime?: boolean;
  /** ISO — chỉ giới hạn ngày chọn được trong bộ chọn lịch; kiểm tra thật sự nằm ở schema */
  min?: string;
  max?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  onBlur?: () => void;
  /** Tên input ẩn chứa giá trị ISO (form gửi bằng FormData) */
  name?: string;
  autoComplete?: string;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** "dd/mm/yyyy[ HH:mm]" đầy đủ và có thật → ISO; null nếu không hợp lệ. Năm 1000–9999 (đúng 4 chữ số). */
export function parseVietnameseDate(text: string, withTime = false): string | null {
  const match = withTime
    ? /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/.exec(text)
    : /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1000) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  if (!withTime) return iso;
  const [hour, minute] = [Number(match[4]), Number(match[5])];
  if (hour > 23 || minute > 59) return null;
  return `${iso}T${match[4]}:${match[5]}`;
}

/** ISO ("yyyy-mm-dd" / "yyyy-mm-ddTHH:mm") → "dd/mm/yyyy[ HH:mm]"; chuỗi khác trả lại nguyên văn. */
export function toVietnameseDate(value: string, withTime = false): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value);
  if (!match) return value;
  const date = `${match[3]}/${match[2]}/${match[1]}`;
  return withTime ? `${date} ${match[4] ?? '00'}:${match[5] ?? '00'}` : date;
}

/** Chữ số đã gõ → "dd/mm/yyyy HH:mm" (dấu phân cách chèn TRƯỚC chữ số kế tiếp để xóa lùi không bị kẹt). */
function maskDigits(digits: string, withTime: boolean): string {
  const limited = digits.slice(0, withTime ? 12 : 8);
  let out = '';
  for (let index = 0; index < limited.length; index += 1) {
    if (index === 2 || index === 4) out += '/';
    if (index === 8) out += ' ';
    if (index === 10) out += ':';
    out += limited[index];
  }
  return out;
}

/** Chuẩn hóa chuỗi người dùng gõ/dán: nhận cả ISO (vd. trình duyệt tự điền ngày sinh) lẫn dd/mm/yyyy. */
function normalizeInput(raw: string, withTime: boolean): string {
  const iso = /^\s*(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(raw);
  if (iso) return toVietnameseDate(raw.trim(), withTime);
  return maskDigits(raw.replace(/\D/g, ''), withTime);
}

const emitted = (text: string, withTime: boolean) => (text === '' ? '' : (parseVietnameseDate(text, withTime) ?? text));

export function DateInput({
  label,
  error,
  hint,
  required,
  disabled,
  id,
  withTime = false,
  min,
  max,
  value,
  defaultValue,
  onChange,
  onBlur,
  name,
  autoComplete,
}: DateInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const describedBy = error ? `${inputId}-error` : `${inputId}-hint`;
  const picker = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(() => toVietnameseDate(value ?? defaultValue ?? '', withTime));
  // Form đặt lại / nạp giá trị mới từ bên ngoài → đồng bộ chuỗi hiển thị (không ghi đè khi đang gõ dở)
  const [previous, setPrevious] = useState(value);
  if (value !== previous) {
    setPrevious(value);
    if (value !== undefined && value !== emitted(text, withTime)) setText(toVietnameseDate(value, withTime));
  }
  const current = emitted(text, withTime);
  const format = withTime ? 'dd/mm/yyyy hh:mm' : 'dd/mm/yyyy';

  function update(next: string) {
    setText(next);
    onChange?.(emitted(next, withTime));
  }

  function openPicker() {
    const element = picker.current;
    if (!element) return;
    element.value = parseVietnameseDate(text, withTime) ?? '';
    try {
      element.showPicker();
    } catch {
      element.focus();
      element.click();
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-semibold text-gray-900">
          {label}
          {required && <span className="ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete={autoComplete ?? 'off'}
          placeholder={format}
          maxLength={withTime ? 16 : 10}
          value={text}
          disabled={disabled}
          required={required}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          onChange={(event: ChangeEvent<HTMLInputElement>) => update(normalizeInput(event.target.value, withTime))}
          onPaste={(event: ClipboardEvent<HTMLInputElement>) => {
            event.preventDefault();
            update(normalizeInput(event.clipboardData.getData('text'), withTime));
          }}
          onBlur={onBlur}
          className={cn(
            'h-11 w-full rounded-lg border bg-white px-3 pr-11 text-sm tabular-nums text-gray-900 placeholder:text-gray-400',
            'transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-gray-50',
            error
              ? 'border-red-500 bg-red-50/40 focus:border-red-500 focus:ring-red-200'
              : 'border-gray-300 focus:border-primary-900 focus:ring-primary-100',
          )}
        />
        <button
          type="button"
          onClick={openPicker}
          disabled={disabled}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-500 hover:text-primary-700 disabled:opacity-50"
          aria-label={label ? `Chọn ${label.toLowerCase()} trên lịch` : 'Chọn ngày trên lịch'}
          tabIndex={-1}
        >
          <CalendarDays className="size-4" aria-hidden />
        </button>
        {/* Bộ chọn lịch của trình duyệt — chỉ để chọn, giá trị hiển thị luôn là dd/mm/yyyy */}
        <input
          ref={picker}
          type={withTime ? 'datetime-local' : 'date'}
          min={min}
          max={max ?? (withTime ? '9999-12-31T23:59' : '9999-12-31')}
          tabIndex={-1}
          aria-hidden
          className="pointer-events-none absolute bottom-0 right-0 size-px opacity-0"
          onChange={(event) => {
            if (event.target.value) update(toVietnameseDate(event.target.value, withTime));
          }}
        />
        {name && <input type="hidden" name={name} value={current} />}
      </div>
      {error ? (
        <p id={`${inputId}-error`} role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      ) : (
        <p id={`${inputId}-hint`} className="text-xs text-gray-600">
          {hint ? `${hint} ` : ''}Định dạng {format}.
        </p>
      )}
    </div>
  );
}
