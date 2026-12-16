'use client';

import { ArrowDown, ArrowUp, ImagePlus, Link2, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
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
import { freeImageRows, type ImageUploadState } from '../image-uploads';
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
/** Ảnh trong lượt "chọn nhiều ảnh" bị lỗi; giữ tệp hợp lệ để thử lại (GS-10). */
type BulkFailure = { key: number; name: string; message: string; file?: File };

/**
 * Danh sách ảnh sản phẩm theo thứ tự hiển thị (ProductImage.sort_order = vị trí, ảnh đầu là ảnh chính).
 * Mỗi ảnh chọn một nguồn: nhập link URL (http(s) hoặc "/shopping/...") hoặc tải ảnh từ máy. Ảnh từ máy được tải
 * lên ngay khi chọn (POST /seller/product-images) và form chỉ giữ đường dẫn `/api/product-images/<id>` trả về.
 * GS-10: số ảnh đang tải và ảnh lỗi chưa xử lý được báo lên form cha qua `onUploadStateChange` để khóa nút Lưu;
 * ảnh lỗi có nút thử lại hoặc bỏ.
 */
export function ProductImageUploader({
  control,
  register,
  setValue,
  errors,
  disabled,
  onUploadStateChange,
}: {
  control: Control<ProductFormInput, unknown, ProductFormValues>;
  register: UseFormRegister<ProductFormInput>;
  setValue: UseFormSetValue<ProductFormInput>;
  errors: FieldErrors<ProductFormInput>;
  disabled?: boolean;
  onUploadStateChange?: (state: ImageUploadState) => void;
}) {
  const { fields, append, remove, move } = useFieldArray({ control, name: 'images' });
  const images = useWatch({ control, name: 'images' }) ?? [];
  // Nguồn của từng dòng theo field.id; dòng chưa chọn thì suy ra từ đường dẫn hiện có
  const [sources, setSources] = useState<Record<string, ImageSource>>({});
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  // Tệp hợp lệ tải lỗi theo field.id, để "Thử lại" gửi lại đúng tệp đó
  const [retryFiles, setRetryFiles] = useState<Record<string, File>>({});
  const bulkInput = useRef<HTMLInputElement>(null);
  const bulkKey = useRef(0);
  const [bulkPending, setBulkPending] = useState(0);
  const [bulkFailures, setBulkFailures] = useState<BulkFailure[]>([]);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const bulkBusy = bulkPending > 0;
  const listError = errors.images?.message ?? errors.images?.root?.message;
  // Đang tải ảnh → khóa đổi thứ tự / xóa dòng để ảnh trả về không rơi nhầm vị trí
  const anyBusy = bulkBusy || Object.keys(uploading).length > 0;
  const freeRows = () =>
    freeImageRows(
      images.map((image) => image.url),
      fields.map((field) => field.id),
      new Set(Object.keys(uploading)),
    );
  const room = freeRows().length + MAX_IMAGES - fields.length;

  // Chỉ đếm dòng còn trên form: dòng đã xóa không giữ khóa nút Lưu
  const uploadingCount = fields.filter((field) => uploading[field.id]).length + bulkPending;
  const failedCount = fields.filter((field) => uploadErrors[field.id]).length + bulkFailures.length;
  useEffect(() => {
    onUploadStateChange?.({ uploading: uploadingCount, failed: failedCount });
  }, [uploadingCount, failedCount, onUploadStateChange]);

  const sourceOf = (id: string, index: number): ImageSource =>
    sources[id] ?? (isUploadedImageUrl(images[index]?.url ?? '') ? 'FILE' : 'URL');

  function setUrl(index: number, url: string) {
    setValue(`images.${index}.url`, url, { shouldDirty: true, shouldValidate: true });
  }

  /** Bỏ lỗi tải của một dòng có chủ đích: dòng giữ ảnh đang có (hoặc vẫn trống). */
  function clearFailure(id: string) {
    setUploadErrors(({ [id]: _removed, ...rest }) => rest);
    setRetryFiles(({ [id]: _removed, ...rest }) => rest);
  }

  function changeSource(id: string, index: number, source: ImageSource) {
    if (sourceOf(id, index) === source) return;
    setSources((current) => ({ ...current, [id]: source }));
    clearFailure(id);
    setValue(`images.${index}.url`, '', { shouldDirty: true });
  }

  function removeRow(id: string, index: number) {
    clearFailure(id);
    remove(index);
  }

  async function uploadInto(id: string, index: number, file: File) {
    const invalid = productImageFileError(file);
    if (invalid) {
      setRetryFiles(({ [id]: _removed, ...rest }) => rest);
      setUploadErrors((current) => ({ ...current, [id]: invalid }));
      return;
    }
    setUploading((current) => ({ ...current, [id]: true }));
    clearFailure(id);
    try {
      const uploaded = await sellerProductApi.uploadImage(file);
      setUrl(index, uploaded.url);
    } catch (error) {
      setRetryFiles((current) => ({ ...current, [id]: file }));
      setUploadErrors((current) => ({ ...current, [id]: getApiErrorMessage(error, 'Không tải được ảnh, vui lòng thử lại') }));
    } finally {
      setUploading(({ [id]: _removed, ...rest }) => rest);
    }
  }

  /** Tải lần lượt từng tệp: điền vào các dòng trống trước (trừ dòng đang tải riêng), sau đó thêm dòng mới. */
  async function uploadFiles(files: File[]) {
    const emptyRows = freeRows();
    const fail = (file: File, message: string, retryable: boolean) =>
      setBulkFailures((current) => [
        ...current,
        { key: ++bulkKey.current, name: file.name, message, file: retryable ? file : undefined },
      ]);
    setBulkPending((count) => count + files.length);
    for (const file of files) {
      try {
        const invalid = productImageFileError(file);
        if (invalid) {
          fail(file, invalid, false);
          continue;
        }
        const { url } = await sellerProductApi.uploadImage(file);
        const target = emptyRows.shift();
        if (target === undefined) {
          append({ url });
        } else {
          setSources((current) => ({ ...current, [fields[target].id]: 'FILE' }));
          setUrl(target, url);
        }
      } catch (error) {
        fail(file, getApiErrorMessage(error, 'không tải được'), true);
      } finally {
        setBulkPending((count) => count - 1);
      }
    }
  }

  /** Chọn nhiều ảnh cùng lúc (tối đa 8 ảnh trên form). */
  async function uploadMany(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!files.length) return;
    setBulkError(files.length > room ? `Chỉ thêm được ${room} ảnh (tối đa ${MAX_IMAGES})` : null);
    await uploadFiles(files.slice(0, room));
  }

  function retryBulk(failure: BulkFailure) {
    if (!failure.file || room <= 0) return;
    setBulkFailures((current) => current.filter((item) => item.key !== failure.key));
    void uploadFiles([failure.file]);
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
                      disabled={busy}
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
                      busy || bulkBusy || disabled ? 'pointer-events-none opacity-60' : ''
                    }`}
                  >
                    <Upload className="size-4" aria-hidden />
                    {busy ? 'Đang tải ảnh…' : url ? 'Chọn ảnh khác' : 'Chọn ảnh từ máy'}
                    <input
                      type="file"
                      accept={PRODUCT_IMAGE_ACCEPT}
                      className="sr-only"
                      disabled={busy || bulkBusy || disabled}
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
                  {uploadErrors[field.id] && (
                    <div className="flex flex-wrap gap-2">
                      {retryFiles[field.id] && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={bulkBusy}
                          onClick={() => void uploadInto(field.id, index, retryFiles[field.id])}
                        >
                          Thử lại
                        </Button>
                      )}
                      <Button type="button" variant="ghost" size="sm" onClick={() => clearFailure(field.id)}>
                        {url ? 'Giữ ảnh hiện tại' : 'Bỏ ảnh lỗi'}
                      </Button>
                    </div>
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
              <Button type="button" variant="ghost" size="sm" aria-label="Xóa ảnh" disabled={anyBusy || fields.length === 1} onClick={() => removeRow(field.id, index)}>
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
      {bulkFailures.length > 0 && (
        <ul className="space-y-2" aria-label="Ảnh tải lỗi">
          {bulkFailures.map((failure) => (
            <li key={failure.key} className="flex flex-wrap items-center gap-2 text-xs">
              <span role="alert" className="font-medium text-red-700">
                {failure.name}: {failure.message}
              </span>
              {failure.file && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={bulkBusy || room <= 0}
                  onClick={() => retryBulk(failure)}
                >
                  Thử lại
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setBulkFailures((current) => current.filter((item) => item.key !== failure.key))}
              >
                Bỏ ảnh này
              </Button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
