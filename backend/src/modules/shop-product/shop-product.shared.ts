import { registerDecorator, type ValidationOptions } from 'class-validator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request.interface';
import type { Prisma } from '../../generated/prisma/client';

/** Hành động ghi vào audit_log.action cho miền Shop & Product (FR-18: lưu lịch sử thay đổi quan trọng). */
export const SHOP_PRODUCT_AUDIT = {
  CATEGORY_CREATE: 'CATEGORY_CREATE',
  CATEGORY_UPDATE: 'CATEGORY_UPDATE',
  CATEGORY_DELETE: 'CATEGORY_DELETE',
  CERTIFICATION_TYPE_CREATE: 'CERTIFICATION_TYPE_CREATE',
  CERTIFICATION_TYPE_UPDATE: 'CERTIFICATION_TYPE_UPDATE',
  CERTIFICATION_TYPE_DELETE: 'CERTIFICATION_TYPE_DELETE',
  GREEN_CRITERIA_PUBLISH: 'GREEN_CRITERIA_PUBLISH',
  SHOP_REGISTER: 'SHOP_REGISTER',
  SHOP_UPDATE: 'SHOP_UPDATE',
  SHOP_RESUBMIT: 'SHOP_RESUBMIT',
  SHOP_REVIEW: 'SHOP_REVIEW',
  SHOP_APPROVE: 'SHOP_APPROVE',
  SHOP_REJECT: 'SHOP_REJECT',
  ROLE_GRANT: 'ROLE_GRANT',
  PRODUCT_CREATE: 'PRODUCT_CREATE',
  PRODUCT_UPDATE: 'PRODUCT_UPDATE',
  PRODUCT_DELETE: 'PRODUCT_DELETE',
  PRODUCT_HIDE: 'PRODUCT_HIDE',
  PRODUCT_SHOW: 'PRODUCT_SHOW',
  PRODUCT_SUBMIT: 'PRODUCT_SUBMIT',
  PRODUCT_APPROVE: 'PRODUCT_APPROVE',
  PRODUCT_SUSPEND: 'PRODUCT_SUSPEND',
  PRODUCT_RESTORE: 'PRODUCT_RESTORE',
  GREEN_CERT_SUBMIT: 'GREEN_CERT_SUBMIT',
  GREEN_CERT_WITHDRAW: 'GREEN_CERT_WITHDRAW',
  GREEN_CERT_REVIEW: 'GREEN_CERT_REVIEW',
  GREEN_EVIDENCE_SUBMIT: 'GREEN_EVIDENCE_SUBMIT',
  GREEN_EVIDENCE_WITHDRAW: 'GREEN_EVIDENCE_WITHDRAW',
  GREEN_EVIDENCE_REVIEW: 'GREEN_EVIDENCE_REVIEW',
  GREEN_CLAIM_SUBMIT: 'GREEN_CLAIM_SUBMIT',
  GREEN_CLAIM_RESUBMIT: 'GREEN_CLAIM_RESUBMIT',
  GREEN_CLAIM_WITHDRAW: 'GREEN_CLAIM_WITHDRAW',
  GREEN_CLAIM_REVIEW: 'GREEN_CLAIM_REVIEW',
  GREEN_EVALUATION_CREATE: 'GREEN_EVALUATION_CREATE',
  GREEN_RECORD_EXPIRE: 'GREEN_RECORD_EXPIRE',
} as const;
export type ShopProductAuditAction = (typeof SHOP_PRODUCT_AUDIT)[keyof typeof SHOP_PRODUCT_AUDIT];

export interface AuditEntry {
  /** NULL khi hệ thống (tác vụ định kỳ) thực hiện. */
  actorUserId: string | null;
  action: ShopProductAuditAction;
  entityType: string;
  entityId: string;
  oldValue?: Prisma.InputJsonValue;
  newValue?: Prisma.InputJsonValue;
  note?: string | null;
}

/** Ghi audit_log trong CÙNG transaction với thay đổi → không có thay đổi nào thiếu nhật ký (UC-22 ngoại lệ). */
export function writeAudit(db: Prisma.TransactionClient, entry: AuditEntry) {
  return db.auditLog.create({ data: { ...entry, note: entry.note ?? null } });
}

export const isAdmin = (user: Pick<AuthenticatedUser, 'roles'>) => user.roles.includes('ADMIN');
export const isStaffOrAdmin = (user: Pick<AuthenticatedUser, 'roles'>) =>
  user.roles.some((role) => role === 'ADMIN' || role === 'STAFF');

/** URL http(s) hoặc đường dẫn nội bộ "/..." (ảnh mẫu nằm ở frontend/public). Không khoảng trắng. */
export const URL_OR_PATH_REGEX = /^(?:https?:\/\/[^\s/$.?#][^\s]*|\/[^\s/][^\s]*)$/i;
export const URL_OR_PATH_MESSAGE = 'Đường dẫn phải là URL http(s) hoặc bắt đầu bằng "/" và không chứa khoảng trắng';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "YYYY-MM-DD" có thật trên lịch → Date 00:00 UTC (cùng cách lưu cột DATE của Prisma); sai → null. */
export function parseDateOnly(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real && year >= 1900 && year <= 2200 ? date : null;
}

/** Date (cột DATE) → "YYYY-MM-DD". */
export const toDateOnly = (date: Date) => date.toISOString().slice(0, 10);

/** Validator: chuỗi ngày YYYY-MM-DD có thật (khớp <input type="date">). */
export function IsDateOnly(options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'isDateOnly',
      target: target.constructor,
      propertyName,
      options: { message: `${propertyName} phải là ngày hợp lệ dạng YYYY-MM-DD`, ...options },
      validator: { validate: (value: unknown) => parseDateOnly(value) !== null },
    });
}

/** Chuỗi ghi chú: trim + gộp khoảng trắng thừa ở hai đầu dòng; giữ xuống dòng. */
export function trimText({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

/** Decimal Prisma → number (trọng số, điểm 2 chữ số thập phân). */
export const decimalToNumber = (value: Prisma.Decimal | null | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);
