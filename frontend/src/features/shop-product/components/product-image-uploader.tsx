'use client';

import { ArrowDown, ArrowUp, ImagePlus, Link2, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import {
  useFieldArray,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormRegister,
  type UseFormSetValue,
} from 'react-hook-form';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { getApiErrorMessage } from '../../../shared/lib/api-client';
import {
  isUploadedImageUrl,
  PRODUCT_IMAGE_ACCEPT,
  productImageFileError,
  type ProductFormInput,
  type ProductFormValues,
} from '../schemas';
import { sellerProductApi } from '../services/seller-product-api';

const MAX_IMAGES = 8;
type ImageSource = 'URL' | 'FILE';

/**
 * Danh sách ảnh sản phẩm theo thứ tự hiển thị (ProductImage.sort_order = vị trí, ảnh đầu là ảnh chính).
 * Mỗi ảnh chọn một nguồn: nhập link URL (http(s) hoặc "/shopping/...") hoặc tải ảnh từ máy. Ảnh từ máy được tải
 * lên ngay khi chọn (POST /seller/product-images) và form chỉ giữ đường dẫn `/api/product-images/<id>` trả về.
 */
export function ProductImageUploader({
  control,
  register,
  setValue,
  errors,
  disabled,
}: {
  control: Control<ProductFormInput, unknown, ProductFormValues>;
  register: UseFormRegister<ProductFormInput>;
  setValue: UseFormSetValue<ProductFormInput>;
  errors: FieldErrors<ProductFormInput>;
  disabled?: boolean;
}) {
  const { fields, append, remove, move } = useFieldArray({ control, name: 'images' });
  const images = useWatch({ control, name: 'images' }) ?? [];
  // Nguồn của từng dòng theo field.id; dòng chưa chọn thì suy ra từ đường dẫn hiện có
  const [sources, setSources] = useState<Record<string, ImageSource>>({});
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const bulkInput = useRef<HTMLInputElement>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const listError = errors.images?.message ?? errors.images?.root?.message;
  // Đang tải ảnh → khóa đổi thứ tự / xóa dòng để ảnh trả về không rơi nhầm vị trí
  const anyBusy = bulkBusy || Object.keys(uploading).length > 0;
  const room = images.filter((image) => image.url.trim() === '').length + MAX_IMAGES - fields.length;

  const sourceOf = (id: string, index: number): ImageSource =>
    sources[id] ?? (isUploadedImageUrl(images[index]?.url ?? '') ? 'FILE' : 'URL');

  function setUrl(index: number, url: string) {
    setValue(`images.${index}.url`, url, { shouldDirty: true, shouldValidate: true });
  }

  function changeSource(id: string, index: number, source: ImageSource) {
    if (sourceOf(id, index) === source) return;
    setSources((current) => ({ ...current, [id]: source }));
    setUploadErrors(({ [id]: _removed, ...rest }) => rest);
    setValue(`images.${index}.url`, '', { shouldDirty: true });
  }

  async function uploadInto(id: string, index: number, file: File) {
    const invalid = productImageFileError(file);
    if (invalid) {
      setUploadErrors((current) => ({ ...current, [id]: invalid }));
      return;
    }
    setUploading((current) => ({ ...current, [id]: true }));
    setUploadErrors(({ [id]: _removed, ...rest }) => rest);
    try {
      const uploaded = await sellerProductApi.uploadImage(file);
      setUrl(index, uploaded.url);
    } catch (error) {
      setUploadErrors((current) => ({ ...current, [id]: getApiErrorMessage(error, 'Không tải được ảnh, vui lòng thử lại') }));
    } finally {
      setUploading(({ [id]: _removed, ...rest }) => rest);
    }
  }

  /** Chọn nhiều ảnh cùng lúc: điền vào các dòng trống trước, sau đó thêm dòng mới (tối đa 8 ảnh). */
  async function uploadMany(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!files.length) return;
    setBulkError(null);
    const emptyRows = images.flatMap((image, index) => (image.url.trim() === '' ? [index] : []));
    const accepted = files.slice(0, room);
    const problems: string[] = files.length > room ? [`Chỉ thêm được ${room} ảnh (tối đa ${MAX_IMAGES})`] : [];
    setBulkBusy(true);
    try {
      for (const file of accepted) {
        const invalid = productImageFileError(file);
        if (invalid) {
          problems.push(`${file.name}: ${invalid}`);
          continue;
        }
        try {
          const { url } = await sellerProductApi.uploadImage(file);
          const target = emptyRows.shift();
          if (target === undefined) {
            append({ url });
          } else {
            setSources((current) => ({ ...current, [fields[target].id]: 'FILE' }));
            setUrl(target, url);
          }
        } catch (error) {
          problems.push(`${file.name}: ${getApiErrorMessage(error, 'không tải được')}`);
        }
      }
    } finally {
      setBulkBusy(false);
      setBulkError(problems.length ? problems.join('; ') : null);
    }
  }

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className="text-sm font-semibold text-gray-900">
        Ảnh sản phẩm <span className="font-normal text-gray-600">(ảnh đầu tiên là ảnh chính, tối đa {MAX_IMAGES})</span>
      </legend>
      <p className="text-xs text-gray-600">
        Mỗi ảnh có thể nhập link URL hoặc tải tệp từ máy (JPG, PNG, WebP, tối đa 5 MiB).
      </p>
      {fields.map((field, index) => {
        const source = sourceOf(field.id, index);
        const url = images[index]?.url?.trim() ?? '';
        const busy = uploading[field.id] ?? false;
        const fieldError = errors.images?.[index]?.url?.message;
        const rowError =
          uploadErrors[field.id] ?? (fieldError && source === 'FILE' && url === '' ? 'Chọn một ảnh từ máy' : fieldError);
        return (
          <div key={field.id} className="flex items-start gap-3 rounded-lg border border-gray-200 p-3">
            <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-gray-100">
              {url ? (
                <img src={url} alt={`Ảnh ${index + 1}`} className="size-full object-cover" />
              ) : (
                <ImagePlus className="size-6 text-gray-400" aria-hidden />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" role="radiogroup" aria-label={`Nguồn ảnh ${index + 1}`}>
                {index === 0 && <span className="text-xs font-semibold text-primary-800">Ảnh chính</span>}
                {(['URL', 'FILE'] as const).map((option) => (
                  <label key={option} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name={`image-source-${field.id}`}
                      value={option}
                      checked={source === option}
                      onChange={() => changeSource(field.id, index, option)}
                      className="accent-primary-800"
                    />
                    {option === 'URL' ? 'Nhập link URL' : 'Tải ảnh từ máy'}
                  </label>
                ))}
              </div>
              {source === 'URL' ? (
                <Input
                  aria-label={`Đường dẫn ảnh ${index + 1}`}
                  placeholder="https://… hoặc /shopping/ten-anh.png"
                  error={rowError}
                  {...register(`images.${index}.url` as const)}
                />
              ) : (
                <div className="space-y-1">
                  <label
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50 ${
                      busy || disabled ? 'pointer-events-none opacity-60' : ''
                    }`}
                  >
                    <Upload className="size-4" aria-hidden />
                    {busy ? 'Đang tải ảnh…' : url ? 'Chọn ảnh khác' : 'Chọn ảnh từ máy'}
                    <input
                      type="file"
                      accept={PRODUCT_IMAGE_ACCEPT}
                      className="sr-only"
                      disabled={busy || disabled}
                      aria-label={`Tệp ảnh ${index + 1}`}
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = '';
                        if (file) void uploadInto(field.id, index, file);
                      }}
                    />
                  </label>
                  {url && !busy && <p className="text-xs text-primary-800">Đã tải ảnh lên.</p>}
                  {rowError && (
                    <p role="alert" className="text-xs font-medium text-red-700">
                      {rowError}
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
              <Button type="button" variant="ghost" size="sm" aria-label="Đưa ảnh lên" disabled={anyBusy || index === 0} onClick={() => move(index, index - 1)}>
                <ArrowUp className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Đưa ảnh xuống"
                disabled={anyBusy || index === fields.length - 1}
                onClick={() => move(index, index + 1)}
              >
                <ArrowDown className="size-4" aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="sm" aria-label="Xóa ảnh" disabled={anyBusy || fields.length === 1} onClick={() => remove(index)}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        );
      })}
      {listError && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {listError}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {fields.length < MAX_IMAGES && (
          <Button type="button" variant="outline" size="sm" onClick={() => append({ url: '' })}>
            <Link2 className="size-4" aria-hidden /> Thêm ảnh bằng link
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          isLoading={bulkBusy}
          disabled={room <= 0}
          onClick={() => bulkInput.current?.click()}
        >
          <Upload className="size-4" aria-hidden /> Tải ảnh từ máy
        </Button>
        <input
          ref={bulkInput}
          type="file"
          accept={PRODUCT_IMAGE_ACCEPT}
          multiple
          className="hidden"
          aria-hidden
          tabIndex={-1}
          onChange={(event) => void uploadMany(event)}
        />
      </div>
      {bulkError && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {bulkError}
        </p>
      )}
    </fieldset>
  );
}
