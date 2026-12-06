import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { assertDocumentUrl, isPdf } from './certification-document';

/**
 * Tài liệu minh chứng (ProductGreenEvidence) và tuyên bố xanh (GreenClaim): Seller gửi URL HOẶC một tệp
 * PDF/JPEG/PNG/WebP tối đa 5 MiB. Loại tệp xác định bằng chữ ký đầu tệp — không tin tên tệp hay MIME
 * do trình duyệt gửi.
 */
export const MAX_GREEN_DOCUMENT_BYTES = 5 * 1024 * 1024;

export const GREEN_DOCUMENT_MIMES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export type GreenDocumentMime = (typeof GREEN_DOCUMENT_MIMES)[number];

export const GREEN_DOCUMENT_EXTENSIONS: Record<GreenDocumentMime, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface GreenDocumentUpload {
  readonly buffer: Buffer;
  readonly size: number;
}

/** Giới hạn multer dùng chung: một tệp, +1 byte để còn trả 413 rõ ràng thay vì lỗi multer chung chung. */
export const greenDocumentUploadLimits = (fields: number) => ({
  files: 1,
  fields,
  parts: fields + 2,
  fieldSize: 8192,
  fileSize: MAX_GREEN_DOCUMENT_BYTES + 1,
});

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function detectGreenDocumentMime(buffer: Buffer): GreenDocumentMime | null {
  if (isPdf(buffer)) return 'application/pdf';
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
  if (
    buffer.length > 12 &&
    buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buffer.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function validateGreenDocumentFile(file: GreenDocumentUpload): { file: Uint8Array<ArrayBuffer>; mime: GreenDocumentMime } {
  if (file.size > MAX_GREEN_DOCUMENT_BYTES) {
    throw new PayloadTooLargeException('Tệp minh chứng phải có dung lượng không quá 5 MiB.');
  }
  const mime = detectGreenDocumentMime(file.buffer);
  if (!mime) {
    throw new BadRequestException('Tệp minh chứng phải là PDF hoặc ảnh JPEG, PNG, WebP hợp lệ.');
  }
  return { file: Uint8Array.from(file.buffer), mime };
}

export type GreenDocument =
  | { url: string; file: null; mime: null }
  | { url: null; file: Uint8Array<ArrayBuffer>; mime: GreenDocumentMime };

/**
 * Hai nguồn cùng lúc → 400. Không có nguồn nào → null (minh chứng tiêu chí bắt buộc có tài liệu thì
 * nơi gọi tự báo lỗi; tuyên bố xanh cho phép bỏ trống).
 */
export function resolveGreenDocument(url: string | undefined, upload?: GreenDocumentUpload): GreenDocument | null {
  if (url && upload) {
    throw new BadRequestException('Chỉ gửi một nguồn tài liệu: URL hoặc tệp PDF/ảnh.');
  }
  if (upload) return { url: null, ...validateGreenDocumentFile(upload) };
  if (url) return { url: assertDocumentUrl(url, 'URL tài liệu'), file: null, mime: null };
  return null;
}
