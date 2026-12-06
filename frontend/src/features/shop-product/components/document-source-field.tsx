'use client';

import type { ChangeEvent } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { Input } from '../../../shared/components/ui/input';
import { GREEN_DOCUMENT_ACCEPT } from '../schemas';

export type DocumentMode = 'URL' | 'FILE';

/**
 * Chọn nguồn tài liệu minh chứng cho Seller: nhập URL hoặc tải một tệp PDF/ảnh (JPG, PNG, WebP; tối đa 5 MiB).
 * Đổi nguồn thì form cha tự xóa giá trị của nguồn kia (xem `onModeChange`).
 */
export function DocumentSourceField({
  legend,
  description,
  required = false,
  mode,
  onModeChange,
  url,
  urlError,
  fileError,
  fileHint,
  onFileChange,
  disabled,
}: {
  legend: string;
  description?: string;
  required?: boolean;
  mode: DocumentMode;
  onModeChange: (mode: DocumentMode) => void;
  url: UseFormRegisterReturn;
  urlError?: string;
  fileError?: string;
  fileHint?: string;
  onFileChange: (file: File | undefined) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-semibold">
        {legend}
        {!required && <span className="font-normal text-gray-600"> (không bắt buộc)</span>}
      </legend>
      {description && <p className="text-xs text-gray-600">{description}</p>}
      <div className="flex flex-wrap gap-4 text-sm">
        {(['URL', 'FILE'] as const).map((option) => (
          <label key={option} className="flex items-center gap-2">
            <input
              type="radio"
              value={option}
              checked={mode === option}
              onChange={() => onModeChange(option)}
              className="accent-primary-800"
            />
            {option === 'URL' ? 'Nhập link URL' : 'Tải tệp PDF hoặc ảnh'}
          </label>
        ))}
      </div>
      {mode === 'URL' ? (
        <Input
          label="URL tài liệu"
          required={required}
          placeholder="https://…/bao-cao-kiem-dinh.pdf"
          error={urlError}
          {...url}
        />
      ) : (
        <Input
          label="Tệp PDF hoặc ảnh"
          type="file"
          accept={GREEN_DOCUMENT_ACCEPT}
          required={required}
          className="py-2"
          hint={fileHint ?? 'Một tệp PDF, JPG, PNG hoặc WebP, tối đa 5 MiB.'}
          error={fileError ?? urlError}
          onChange={(event: ChangeEvent<HTMLInputElement>) => onFileChange(event.currentTarget.files?.[0])}
        />
      )}
    </fieldset>
  );
}
