import type { ReactNode } from 'react';

/** Trạng thái rỗng dùng chung: biểu tượng + tiêu đề + mô tả + hành động gợi ý. */
export function EmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center"
    >
      {icon && <div className="rounded-full bg-primary-50 p-3 text-primary-800">{icon}</div>}
      <p className="text-lg font-semibold text-gray-900">{title}</p>
      {description && <p className="max-w-md text-sm text-gray-600">{description}</p>}
      {children && <div className="mt-2 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}
