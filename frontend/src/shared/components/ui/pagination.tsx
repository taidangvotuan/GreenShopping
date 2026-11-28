import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../utils/cn.util';
import { Button } from './button';

type PageItem = number | 'gap';

/** 1 … 4 5 [6] 7 8 … 20 — luôn có trang đầu, trang cuối và 1 trang mỗi bên trang hiện tại. */
export function pageItems(page: number, count: number): PageItem[] {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1);
  const pages = [...new Set([1, page - 1, page, page + 1, count])]
    .filter((value) => value >= 1 && value <= count)
    .sort((a, b) => a - b);
  const items: PageItem[] = [];
  for (const value of pages) {
    const previous = items.at(-1);
    if (typeof previous === 'number' && value - previous > 1) items.push('gap');
    items.push(value);
  }
  return items;
}

/** Phân trang (Figma Catalog: 1 2 3 4 · Trang tiếp). Ẩn khi chỉ có một trang. */
export function Pagination({
  page,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const count = Math.max(1, Math.ceil(total / pageSize));
  if (count < 2 && page === 1) return null;
  return (
    <nav
      aria-label="Phân trang"
      className="mt-6 flex flex-wrap items-center justify-center gap-2 text-sm"
    >
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft className="size-4" aria-hidden />
        Trang trước
      </Button>
      <ol className="flex items-center gap-1">
        {pageItems(page, count).map((item, index) =>
          item === 'gap' ? (
            <li key={`gap-${index}`} aria-hidden className="px-1 text-gray-500">
              …
            </li>
          ) : (
            <li key={item}>
              <button
                type="button"
                aria-label={`Trang ${item}`}
                aria-current={item === page ? 'page' : undefined}
                onClick={() => onChange(item)}
                className={cn(
                  'h-8 min-w-8 rounded-lg border px-2 font-semibold tabular-nums transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
                  item === page
                    ? 'border-primary-900 bg-primary-900 text-white'
                    : 'border-gray-300 bg-white text-primary-900 hover:bg-primary-50',
                )}
              >
                {item}
              </button>
            </li>
          ),
        )}
      </ol>
      <Button
        variant="outline"
        size="sm"
        disabled={page >= count}
        onClick={() => onChange(page + 1)}
      >
        Trang sau
        <ChevronRight className="size-4" aria-hidden />
      </Button>
    </nav>
  );
}
