import { BadgeCheck, Leaf } from 'lucide-react';
import { cn } from '../../../shared/utils/cn.util';
import { formatDateOnly } from '../../../shared/utils/date.util';
import type { Certification } from '../types';

const CERTIFICATION_LABELS: Record<string, string> = {
  FSC: 'FSC',
  GRS: 'GRS',
  ORGANIC: 'Organic',
  ISO14001: 'ISO 14001',
};

export const certificationLabel = (certification: Certification) =>
  (certification.code && CERTIFICATION_LABELS[certification.code]) ||
  certification.code ||
  certification.name;

const chip =
  'inline-flex items-center gap-1 rounded-md bg-white/95 px-2 py-0.5 text-xs font-semibold text-primary-800 shadow-sm ring-1 ring-primary-200';

/**
 * Nhãn xanh trên thẻ sản phẩm (FR-04, chống greenwashing): KHÔNG có chứng nhận hợp lệ → không hiển thị gì,
 * kể cả Green Score. Backend đã chỉ trả chứng nhận APPROVED còn hạn; đây là lớp chặn thứ hai ở giao diện.
 */
export function GreenLabels({
  certifications,
  greenScore,
  max = 2,
  className,
}: {
  certifications: Certification[];
  greenScore: number | null;
  max?: number;
  className?: string;
}) {
  if (certifications.length === 0) return null;
  const shown = certifications.slice(0, max);
  const hidden = certifications.length - shown.length;
  return (
    <ul className={cn('flex flex-wrap gap-1', className)} aria-label="Nhãn xanh đã được duyệt">
      {shown.map((certification) => (
        <li key={certification.id}>
          <span
            className={chip}
            title={`${certification.name} · Số hiệu ${certification.certificateNumber} · Hiệu lực đến ${formatDateOnly(certification.expiresAt)}`}
          >
            <Leaf className="size-3.5" aria-hidden />
            {certificationLabel(certification)}
          </span>
        </li>
      ))}
      {hidden > 0 && (
        <li>
          <span className={chip} title={`Thêm ${hidden} chứng nhận đã duyệt`}>
            +{hidden}
          </span>
        </li>
      )}
      {greenScore !== null && (
        <li>
          <span className={cn(chip, 'bg-primary-900/90 text-white ring-primary-900')}>
            Green Score {greenScore}
          </span>
        </li>
      )}
    </ul>
  );
}

/** Danh sách chứng nhận đầy đủ cho trang chi tiết (tổ chức cấp, số hiệu, hạn hiệu lực). */
export function CertificationList({ certifications }: { certifications: Certification[] }) {
  if (certifications.length === 0) {
    return (
      <p className="text-sm text-gray-600">
        Sản phẩm chưa có chứng nhận xanh đã được duyệt và còn hiệu lực.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {certifications.map((certification) => (
        <li key={certification.id} className="flex gap-2 rounded-lg bg-primary-50 p-3 text-sm">
          <BadgeCheck className="mt-0.5 size-4 shrink-0 text-primary-800" aria-hidden />
          <div>
            <p className="font-semibold text-primary-900">{certification.name}</p>
            <p className="text-gray-700">
              {certification.issuer} · Số hiệu {certification.certificateNumber} · Hiệu lực đến{' '}
              {formatDateOnly(certification.expiresAt)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
