import { EmptyState } from '../../../shared/components/feedback/empty-state';
import type { CertificationRecord, CertificationStatus } from '../types';
import { CertificationDocument } from './certification-document';

const statuses = {
  PENDING: { label: 'Chờ duyệt', className: 'bg-amber-50 text-amber-900' },
  APPROVED: { label: 'Đã duyệt', className: 'bg-primary-100 text-primary-900' },
  REJECTED: { label: 'Từ chối', className: 'bg-red-50 text-red-800' },
  EXPIRED: { label: 'Hết hạn', className: 'bg-gray-100 text-gray-700' },
} satisfies Record<CertificationStatus, { label: string; className: string }>;

const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeZone: 'UTC',
});

export function SellerCertificationList({ records }: { records: CertificationRecord[] }) {
  if (records.length === 0) return <EmptyState title="Chưa có tài liệu chứng nhận" />;

  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {records.map((record) => {
        const status = statuses[record.verificationStatus];
        return (
          <li key={record.id} className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="break-words font-semibold">{record.name}</h3>
                <p className="break-words text-sm text-gray-600">
                  {record.productName} · {record.shopName}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status.className}`}>
                {status.label}
              </span>
            </div>
            <p className="break-words text-sm text-gray-700">
              {record.certificateNumber} · {record.issuer}
            </p>
            <p className="text-sm text-gray-600">
              Hết hạn{' '}
              <time dateTime={record.expiresAt}>
                {dateFormatter.format(new Date(record.expiresAt))}
              </time>
            </p>
            {record.reviewNote && (
              <p className="whitespace-pre-line break-words text-sm text-gray-700">
                {record.reviewNote}
              </p>
            )}
            <CertificationDocument record={record} />
          </li>
        );
      })}
    </ul>
  );
}
