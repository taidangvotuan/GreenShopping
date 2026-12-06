import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { URL_OR_PATH_MESSAGE, URL_OR_PATH_REGEX } from '../shop-product.shared';

export const MAX_CERTIFICATION_PDF_BYTES = 5 * 1024 * 1024;

export interface CertificationPdfUpload {
  readonly buffer: Buffer;
  readonly size: number;
}

export function validateCertificationDocument(
  documentUrl: string | undefined,
  file?: CertificationPdfUpload,
) {
  if (Boolean(documentUrl) === Boolean(file)) {
    throw new BadRequestException('Mỗi loại chứng nhận chỉ nhận một tệp PDF hoặc một URL.');
  }
  if (file) {
    if (file.size > MAX_CERTIFICATION_PDF_BYTES) {
      throw new PayloadTooLargeException('Tệp PDF phải có dung lượng không quá 5 MiB.');
    }
    if (!isPdf(file.buffer)) {
      throw new BadRequestException('Tệp chứng nhận phải là PDF hợp lệ.');
    }
    return { documentPdf: Uint8Array.from(file.buffer), documentUrl: null };
  }
  return { documentUrl: assertDocumentUrl(documentUrl!, 'URL chứng nhận'), documentPdf: null };
}

/** PDF 1.0–1.7 hoặc 2.0, kết thúc bằng %%EOF (cho phép khoảng trắng cuối). */
export function isPdf(buffer: Buffer): boolean {
  const header = buffer.subarray(0, 12).toString('latin1');
  const trailer = buffer.subarray(-1024).toString('latin1');
  return /^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(header) && /%%EOF[\t\n\f\r ]*$/.test(trailer);
}

/** URL tuyệt đối http(s) không kèm thông tin đăng nhập, hoặc đường dẫn nội bộ bắt đầu bằng "/". */
export function assertDocumentUrl(url: string, label: string): string {
  if (!URL_OR_PATH_REGEX.test(url) || url.includes('\\')) {
    throw new BadRequestException(URL_OR_PATH_MESSAGE);
  }
  if (!url.startsWith('/')) {
    try {
      const parsed = new URL(url);
      if (!parsed.hostname || parsed.username || parsed.password) throw new TypeError();
    } catch {
      throw new BadRequestException(`${label} phải là liên kết HTTP hoặc HTTPS hợp lệ.`);
    }
  }
  return url;
}
