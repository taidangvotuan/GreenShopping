import { z } from 'zod';

/**
 * Schema form của Phase 1 — KHỚP với DTO backend (class-validator) trong backend/src/modules/shop-product/**.
 * Backend vẫn kiểm tra lại toàn bộ; schema ở đây để báo lỗi ngay trên form.
 */
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const URL_OR_PATH_REGEX = /^(?:https?:\/\/[^\s/$.?#][^\s]*|\/[^\s/][^\s]*)$/i;
export const BRAND_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
export const CRITERION_CODE_REGEX = /^[A-Z][A-Z0-9_]{1,49}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const URL_MESSAGE = 'Đường dẫn phải là URL http(s) hoặc bắt đầu bằng "/"';

const collapse = (value: string) => value.replace(/\s+/g, ' ');
const optionalText = (max: number, message?: string) => z.string().trim().max(max, message);
const optionalUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => value === '' || URL_OR_PATH_REGEX.test(value), URL_MESSAGE);
const dateField = (label: string) =>
  z.string().regex(DATE_REGEX, `Vui lòng chọn ${label}`);
const todayIso = () => new Date().toISOString().slice(0, 10);
/** Hôm nay theo giờ Việt Nam (YYYY-MM-DD) — khớp todayInVietnam() của backend. */
export const todayInVietnam = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

/** '' → undefined trước khi gửi API (trường tùy chọn). */
export const blankToUndefined = <T extends Record<string, unknown>>(values: T): T =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value === '' ? undefined : value])) as T;

// ---- UC-15: shop
export const shopSchema = z.object({
  name: z.string().trim().min(2, 'Tên shop tối thiểu 2 ký tự').max(150, 'Tên shop tối đa 150 ký tự').transform(collapse),
  slug: z
    .string()
    .trim()
    .max(220)
    .refine((value) => value === '' || SLUG_REGEX.test(value), 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang'),
  description: optionalText(2000, 'Mô tả tối đa 2000 ký tự'),
  /** Tỉnh/thành gửi hàng — dùng ước lượng quãng đường khi tính CO2e của đơn. */
  province: optionalText(100, 'Tỉnh/thành tối đa 100 ký tự'),
  logoUrl: optionalUrl,
  brandColor: z
    .string()
    .trim()
    .refine((value) => value === '' || BRAND_COLOR_REGEX.test(value), 'Màu thương hiệu phải có dạng #RRGGBB'),
  shippingFee: z
    .number({ error: 'Phí giao hàng là số (VND)' })
    .int('Phí giao hàng là số nguyên')
    .min(0, 'Phí giao hàng không âm')
    .max(1_000_000, 'Phí giao hàng tối đa 1.000.000 ₫'),
});
export type ShopFormInput = z.input<typeof shopSchema>;
export type ShopFormValues = z.output<typeof shopSchema>;

// ---- UC-11: sản phẩm
export const productSchema = z.object({
  name: z.string().trim().min(2, 'Tên sản phẩm tối thiểu 2 ký tự').max(150, 'Tên sản phẩm tối đa 150 ký tự').transform(collapse),
  description: z.string().trim().min(1, 'Vui lòng nhập mô tả').max(5000, 'Mô tả tối đa 5000 ký tự'),
  price: z
    .number({ error: 'Vui lòng nhập giá bán' })
    .int('Giá bán là số nguyên (VND)')
    .min(0, 'Giá bán không âm')
    .max(1_000_000_000, 'Giá bán tối đa 1.000.000.000 ₫'),
  stock: z.number({ error: 'Vui lòng nhập tồn kho' }).int('Tồn kho là số nguyên').min(0, 'Tồn kho không âm').max(1_000_000),
  weightGrams: z
    .number({ error: 'Khối lượng phải là số nguyên theo gam' })
    .int('Khối lượng phải là số nguyên theo gam')
    .min(1, 'Khối lượng tối thiểu 1 g')
    .max(1_000_000, 'Khối lượng tối đa 1.000.000 g')
    .nullable(),
  categoryId: z.string(),
  images: z
    .array(z.object({ url: z.string().trim().min(1, 'Nhập đường dẫn ảnh').max(500).regex(URL_OR_PATH_REGEX, URL_MESSAGE) }))
    .min(1, 'Cần ít nhất 1 ảnh sản phẩm')
    .max(8, 'Tối đa 8 ảnh')
    .refine((list) => new Set(list.map((item) => item.url.trim())).size === list.length, 'Ảnh sản phẩm bị trùng'),
});
export type ProductFormInput = z.input<typeof productSchema>;
export type ProductFormValues = z.output<typeof productSchema>;

/** Ảnh sản phẩm tải từ máy — khớp product-image-files.service.ts (backend kiểm lại bằng chữ ký tệp). */
export const PRODUCT_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
const UPLOADED_IMAGE_URL = /^\/api\/product-images\/[0-9a-f-]{36}$/i;

/** Đường dẫn ảnh do backend cấp sau khi tải lên (`/api/product-images/<id>`). */
export const isUploadedImageUrl = (url: string) => UPLOADED_IMAGE_URL.test(url.trim());

/** Kiểm tra nhanh trước khi tải lên; trả về thông báo lỗi hoặc null. */
export function productImageFileError(file: File): string | null {
  if (!/\.(jpe?g|png|webp)$/i.test(file.name) && !/^image\/(jpeg|png|webp)$/.test(file.type)) {
    return 'Chỉ nhận ảnh JPG, PNG hoặc WebP';
  }
  if (file.size === 0) return 'Tệp ảnh trống';
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) return 'Ảnh tối đa 5 MiB';
  return null;
}

// ---- UC-10: danh mục
export const categorySchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên danh mục').max(150, 'Tên danh mục tối đa 150 ký tự').transform(collapse),
  slug: z
    .string()
    .trim()
    .max(180)
    .refine((value) => value === '' || SLUG_REGEX.test(value), 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang'),
  // Ô chọn bị khóa (danh mục đang có con) → react-hook-form trả undefined
  parentId: z.string().optional(),
});
export type CategoryFormInput = z.input<typeof categorySchema>;
export type CategoryFormValues = z.output<typeof categorySchema>;

// ---- UC-20: loại chứng nhận + bộ tiêu chí
export const certificationTypeSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên chứng nhận').max(150).transform(collapse),
  issuer: z.string().trim().min(1, 'Vui lòng nhập tổ chức cấp').max(200).transform(collapse),
  standardCode: z
    .string()
    .trim()
    .max(100)
    .refine((value) => value === '' || /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value), 'Mã chỉ gồm chữ, số, . _ -'),
  description: optionalText(2000),
});
export type CertificationTypeFormInput = z.input<typeof certificationTypeSchema>;
export type CertificationTypeFormValues = z.output<typeof certificationTypeSchema>;

const cents = (value: number) => Math.round(value * 100);
export const criteriaSchema = z
  .object({
    criteria: z
      .array(
        z.object({
          code: z
            .string()
            .trim()
            .transform((value) => value.toUpperCase())
            .pipe(z.string().regex(CRITERION_CODE_REGEX, 'Mã gồm 2–50 ký tự A-Z, 0-9, _')),
          name: z.string().trim().min(1, 'Nhập tên tiêu chí').max(150).transform(collapse),
          description: optionalText(2000),
          weight: z
            .number({ error: 'Nhập trọng số' })
            .gt(0, 'Trọng số phải lớn hơn 0')
            .max(100, 'Tối đa 100')
            .refine((value) => Math.abs(value * 100 - cents(value)) < 1e-6, 'Tối đa 2 chữ số thập phân'),
          isRequired: z.boolean(),
        }),
      )
      .min(1, 'Cần ít nhất 1 tiêu chí')
      .max(20, 'Tối đa 20 tiêu chí'),
  })
  .superRefine(({ criteria }, ctx) => {
    const total = criteria.reduce((sum, item) => sum + cents(item.weight || 0), 0);
    if (total !== 10_000) {
      ctx.addIssue({ code: 'custom', path: ['criteria'], message: `Tổng trọng số phải bằng 100 (hiện là ${total / 100})` });
    }
    const codes = criteria.map((item) => item.code.trim().toUpperCase());
    codes.forEach((code, index) => {
      if (code && codes.indexOf(code) !== index) {
        ctx.addIssue({ code: 'custom', path: ['criteria', index, 'code'], message: 'Mã tiêu chí bị trùng' });
      }
    });
  });
export type CriteriaFormInput = z.input<typeof criteriaSchema>;
export type CriteriaFormValues = z.output<typeof criteriaSchema>;

// ---- UC-11 <<extend>>: hồ sơ xanh
export const maxCertificationPdfBytes = 5 * 1024 * 1024;

export function certificationDocumentLink(value: string | null) {
  if (!value || /[\s\\]/.test(value)) return null;
  if (/^\/[^/]/.test(value)) return value;
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url.href;
  } catch {
    return null;
  }
}

export const certificationSubmitSchema = z
  .object({
    certificationId: z.string().min(1, 'Chọn loại chứng nhận'),
    certificateNumber: z.string().trim().min(1, 'Nhập số hiệu chứng nhận').max(150),
    issuedAt: dateField('ngày cấp'),
    expiresAt: dateField('ngày hết hạn'),
    documentUrl: z.string().trim().max(2000)
      .refine((value) => value === '' || certificationDocumentLink(value) !== null, URL_MESSAGE),
    document: z.file()
      .min(1, 'Tệp PDF trống')
      .max(maxCertificationPdfBytes, 'Tệp PDF tối đa 5 MiB')
      .refine((file) => /\.pdf$/i.test(file.name), 'Chọn tệp có đuôi .pdf')
      .optional(),
  })
  .refine((value) => Boolean(value.documentUrl) !== Boolean(value.document), {
    path: ['documentUrl'],
    message: 'Chọn một tệp PDF hoặc nhập một URL tài liệu.',
  })
  .refine((value) => value.expiresAt > value.issuedAt, { path: ['expiresAt'], message: 'Ngày hết hạn phải sau ngày cấp' })
  .refine((value) => value.issuedAt <= todayIso(), { path: ['issuedAt'], message: 'Ngày cấp không được ở tương lai' })
  .refine((value) => value.expiresAt > todayIso(), { path: ['expiresAt'], message: 'Chứng nhận đã hết hạn' });
export type CertificationSubmitInput = z.input<typeof certificationSubmitSchema>;

/** Tệp minh chứng: PDF hoặc ảnh JPEG/PNG/WebP, tối đa 5 MiB (backend kiểm lại theo chữ ký tệp). */
export const maxGreenDocumentBytes = 5 * 1024 * 1024;
export const GREEN_DOCUMENT_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp';
const greenDocumentFile = z
  .file()
  .min(1, 'Tệp trống')
  .max(maxGreenDocumentBytes, 'Tệp tối đa 5 MiB')
  .refine((file) => /\.(pdf|jpe?g|png|webp)$/i.test(file.name), 'Chỉ nhận tệp PDF, JPG, PNG hoặc WebP')
  .optional();
const ONE_DOCUMENT = 'Chọn một tệp PDF/ảnh hoặc nhập một URL tài liệu.';

export const evidenceSubmitSchema = z
  .object({
    criterionId: z.string().min(1, 'Chọn tiêu chí'),
    documentUrl: optionalUrl,
    document: greenDocumentFile,
    description: optionalText(2000),
    source: optionalText(255),
    validFrom: dateField('ngày bắt đầu hiệu lực'),
    validTo: dateField('ngày hết hiệu lực'),
  })
  .refine((value) => Boolean(value.documentUrl) !== Boolean(value.document), { path: ['documentUrl'], message: ONE_DOCUMENT })
  .refine((value) => value.validFrom >= todayInVietnam(), {
    path: ['validFrom'],
    message: 'Ngày bắt đầu hiệu lực phải từ hôm nay trở đi',
  })
  .refine((value) => value.validTo > value.validFrom, { path: ['validTo'], message: 'Ngày hết hiệu lực phải sau ngày bắt đầu' })
  .refine((value) => value.validTo > todayIso(), { path: ['validTo'], message: 'Minh chứng đã hết hiệu lực' });
export type EvidenceSubmitInput = z.input<typeof evidenceSubmitSchema>;

export const claimSubmitSchema = z
  .object({
    claimType: z.enum(['RECYCLED', 'ORGANIC', 'LOW_CARBON'], { error: 'Chọn loại tuyên bố' }),
    claimTitle: z.string().trim().min(5, 'Tiêu đề tối thiểu 5 ký tự').max(200).transform(collapse),
    claimContent: z.string().trim().min(10, 'Nội dung tối thiểu 10 ký tự').max(5000),
    evidenceUrl: optionalUrl,
    document: greenDocumentFile,
  })
  .refine((value) => !(value.evidenceUrl && value.document), { path: ['evidenceUrl'], message: ONE_DOCUMENT });
export type ClaimSubmitInput = z.input<typeof claimSubmitSchema>;
export type ClaimSubmitValues = z.output<typeof claimSubmitSchema>;

/** Lý do từ chối / tạm gỡ / yêu cầu bổ sung — bắt buộc (UC-09 <<extend>>, UC-22). */
export const reasonSchema = z.object({
  reason: z.string().trim().min(5, 'Vui lòng nhập lý do (tối thiểu 5 ký tự)').max(1000, 'Tối đa 1000 ký tự'),
});
export type ReasonFormInput = z.input<typeof reasonSchema>;
