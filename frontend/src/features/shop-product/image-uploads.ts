/** GS-10: tình trạng ảnh tải từ máy mà trình tải ảnh báo lên form sản phẩm. */
export interface ImageUploadState {
  /** Ảnh đang tải lên (từng dòng và "chọn nhiều ảnh"). */
  uploading: number;
  /** Ảnh tải lỗi chưa được thử lại thành công hoặc bỏ có chủ đích. */
  failed: number;
}

export const NO_IMAGE_UPLOADS: ImageUploadState = { uploading: 0, failed: 0 };

/** Lý do khóa nút Lưu; null khi đã biết kết quả mọi ảnh và không còn ảnh lỗi chờ xử lý. */
export function imageUploadBlock({ uploading, failed }: ImageUploadState): string | null {
  if (uploading > 0) return `Đang tải ${uploading} ảnh. Chờ tải xong rồi lưu.`;
  if (failed > 0) return `${failed} ảnh tải lỗi. Thử lại hoặc bỏ ảnh đó rồi lưu.`;
  return null;
}

/**
 * Vị trí dòng trống nhận ảnh từ "chọn nhiều ảnh". Bỏ qua dòng đang tải ảnh riêng, nếu không ảnh trả về của dòng
 * đó sẽ ghi đè ảnh vừa điền.
 */
export function freeImageRows(urls: string[], rowIds: string[], busyRowIds: ReadonlySet<string>): number[] {
  return urls.flatMap((url, index) => (url.trim() === '' && !busyRowIds.has(rowIds[index]) ? [index] : []));
}
