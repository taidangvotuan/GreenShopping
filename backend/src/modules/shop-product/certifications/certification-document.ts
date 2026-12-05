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
    const header = file.buffer.subarray(0, 12).toString('latin1');
    const trailer = file.buffer.subarray(-1024).toString('latin1');
    if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(header) || !/%%EOF[\t\n\f\r ]*$/.test(trailer)) {
      throw new BadRequestException('Tệp chứng nhận phải là PDF hợp lệ.');
    }
    return { documentPdf: Uint8Array.from(file.buffer), documentUrl: null };
  }
  const url = documentUrl!;
  if (!URL_OR_PATH_REGEX.test(url) || url.includes('\\')) {
    throw new BadRequestException(URL_OR_PATH_MESSAGE);
  }
  if (!url.startsWith('/')) {
    try {
      const parsed = new URL(url);
      if (!parsed.hostname || parsed.username || parsed.password) throw new TypeError();
    } catch {
      throw new BadRequestException('URL chứng nhận phải là liên kết HTTP hoặc HTTPS hợp lệ.');
    }
  }
  return { documentUrl: url, documentPdf: null };
}
