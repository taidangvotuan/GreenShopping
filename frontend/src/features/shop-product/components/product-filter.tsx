'use client';

import { ArrowUpDown, BadgeCheck, SlidersHorizontal, X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '../../../shared/utils/cn.util';
import { activeFilterCount, SORT_OPTIONS, type CatalogFilters } from '../filter-params';
import type { CategoryFacet, ProductFacets, ProductSort } from '../types';

type Patch = Partial<CatalogFilters>;

const optionRow =
  'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-primary-50 has-[:disabled]:cursor-not-allowed has-[:disabled]:text-gray-400 has-[:disabled]:hover:bg-transparent has-[:checked]:bg-primary-50 has-[:checked]:font-semibold has-[:checked]:text-primary-900 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500';

/** Danh mục cha trước, danh mục con thụt vào ngay dưới cha (danh mục 2 cấp). */
function orderCategories(categories: CategoryFacet[]) {
  const roots = categories.filter((category) => !category.parentId);
  return roots.flatMap((root) => [
    { category: root, depth: 0 },
    ...categories
      .filter((category) => category.parentId === root.id)
      .map((category) => ({ category, depth: 1 })),
  ]);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="border-t border-gray-200 pt-4">
      <legend className="mb-2 text-sm font-semibold text-gray-900">{title}</legend>
      {children}
    </fieldset>
  );
}

function RadioOption({
  name,
  label,
  count,
  checked,
  depth = 0,
  onSelect,
}: {
  name: string;
  label: string;
  count?: number;
  checked: boolean;
  depth?: number;
  onSelect: () => void;
}) {
  return (
    <label className={cn(optionRow, depth > 0 && 'ml-4')}>
      <span className="flex min-w-0 items-center gap-2">
        <input
          type="radio"
          name={name}
          checked={checked}
          // Mục 0 sản phẩm theo bộ lọc hiện tại: khóa để không dẫn vào ngõ cụt (trừ khi đang được chọn)
          disabled={count === 0 && !checked}
          onChange={onSelect}
          className="size-4 shrink-0 accent-primary-800"
        />
        <span className="truncate">{label}</span>
      </span>
      {count !== undefined && <span className="text-xs tabular-nums text-gray-500">{count}</span>}
    </label>
  );
}

/**
 * Bộ lọc (Figma Screens/Catalog): sidebar trái trên desktop; trên mobile là panel gập/mở bằng nút "Bộ lọc"
 * của ProductToolbar (cùng một phần tử, ẩn/hiện bằng CSS → không nhân đôi nhóm radio).
 */
export function ProductFilter({
  id,
  open,
  filters,
  facets,
  total,
  onChange,
  onReset,
}: {
  id: string;
  open: boolean;
  filters: CatalogFilters;
  facets: ProductFacets | undefined;
  total: number | undefined;
  onChange: (patch: Patch) => void;
  onReset: () => void;
}) {
  const name = useId();
  const active = activeFilterCount(filters);

  return (
    <aside
      id={id}
      aria-label="Bộ lọc sản phẩm"
      className={cn(
        'mb-5 space-y-4 rounded-xl border border-gray-200 bg-white p-4 lg:mb-0 lg:block lg:border-0 lg:bg-transparent lg:p-0',
        !open && 'hidden',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-gray-900">Bộ lọc</h2>
        <button
          type="button"
          onClick={onReset}
          disabled={active === 0}
          className="text-sm font-medium text-primary-800 hover:underline disabled:cursor-not-allowed disabled:text-gray-400 disabled:no-underline"
        >
          Xóa bộ lọc
        </button>
      </div>
      <p className="text-sm text-gray-600" aria-live="polite">
        {total === undefined ? 'Đang đếm kết quả…' : `${total.toLocaleString('vi-VN')} sản phẩm phù hợp`}
      </p>

      <Section title="Danh mục">
        <div className="space-y-0.5">
          <RadioOption
            name={`${name}-category`}
            label="Tất cả"
            checked={!filters.category}
            onSelect={() => onChange({ category: null })}
          />
          {facets
            ? orderCategories(facets.categories).map(({ category, depth }) => (
                <RadioOption
                  key={category.id}
                  name={`${name}-category`}
                  label={category.name}
                  count={category.productCount}
                  depth={depth}
                  checked={filters.category === category.slug}
                  onSelect={() => onChange({ category: category.slug })}
                />
              ))
            : <FacetSkeleton />}
        </div>
      </Section>

      <Section title="Cửa hàng">
        <div className="space-y-0.5">
          <RadioOption
            name={`${name}-shop`}
            label="Tất cả"
            checked={!filters.shop}
            onSelect={() => onChange({ shop: null })}
          />
          {facets
            ? facets.shops.map((shop) => (
                <RadioOption
                  key={shop.id}
                  name={`${name}-shop`}
                  label={shop.name}
                  count={shop.productCount}
                  checked={filters.shop === shop.slug}
                  onSelect={() => onChange({ shop: shop.slug })}
                />
              ))
            : <FacetSkeleton />}
        </div>
      </Section>

      <Section title="Chứng nhận xanh">
        <label className={cn(optionRow, 'items-start justify-start')}>
          <input
            type="checkbox"
            checked={filters.cert}
            onChange={(event) => onChange({ cert: event.target.checked })}
            className="mt-0.5 size-4 shrink-0 accent-primary-800"
          />
          <span>Chỉ sản phẩm có chứng nhận xanh (Đã duyệt)</span>
        </label>
        <p className="mt-2 flex gap-1.5 text-xs text-gray-500">
          <BadgeCheck className="size-4 shrink-0 text-primary-700" aria-hidden />
          Nhãn xanh chỉ hiển thị khi chứng nhận đã được duyệt và còn hiệu lực.
        </p>
      </Section>
    </aside>
  );
}

function FacetSkeleton() {
  return (
    <div aria-hidden className="space-y-2 px-2 py-1">
      {[0, 1, 2].map((key) => (
        <div key={key} className="h-4 w-3/4 animate-pulse rounded bg-gray-100" />
      ))}
    </div>
  );
}

export function ProductSortSelect({
  value,
  onChange,
}: {
  value: ProductSort;
  onChange: (sort: ProductSort) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="flex items-center gap-1 text-sm text-gray-600">
        <ArrowUpDown className="size-4" aria-hidden />
        <span className="sr-only sm:not-sr-only">Sắp xếp</span>
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          const next = SORT_OPTIONS.find((option) => option.value === event.target.value);
          if (next) onChange(next.value);
        }}
        className="h-9 rounded-lg border border-gray-300 bg-white px-2 text-sm font-semibold text-primary-900 focus:border-primary-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Thanh công cụ trên lưới: nút mở bộ lọc (chỉ mobile/tablet) + sắp xếp. */
export function ProductToolbar({
  panelId,
  open,
  filters,
  onToggle,
  onChange,
}: {
  panelId: string;
  open: boolean;
  filters: CatalogFilters;
  onToggle: () => void;
  onChange: (patch: Patch) => void;
}) {
  const active = activeFilterCount(filters);
  return (
    <div className="flex w-full items-center justify-between gap-3 lg:w-auto">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-primary-900 hover:bg-primary-50 lg:hidden"
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        Bộ lọc{active > 0 ? ` (${active})` : ''}
      </button>
      <div className="ml-auto">
        <ProductSortSelect value={filters.sort} onChange={(sort) => onChange({ sort })} />
      </div>
    </div>
  );
}

/** Chip các điều kiện đang áp dụng; bấm × để bỏ từng điều kiện. */
export function ActiveFilterChips({
  filters,
  facets,
  onChange,
}: {
  filters: CatalogFilters;
  facets: ProductFacets | undefined;
  onChange: (patch: Patch) => void;
}) {
  const chips: { key: string; label: string; patch: Patch }[] = [];
  if (filters.q) chips.push({ key: 'q', label: `Từ khóa: “${filters.q}”`, patch: { q: '' } });
  if (filters.category) {
    const name = facets?.categories.find((c) => c.slug === filters.category)?.name ?? filters.category;
    chips.push({ key: 'category', label: name, patch: { category: null } });
  }
  if (filters.shop) {
    const name = facets?.shops.find((shop) => shop.slug === filters.shop)?.name ?? filters.shop;
    chips.push({ key: 'shop', label: name, patch: { shop: null } });
  }
  if (filters.cert) chips.push({ key: 'cert', label: 'Có chứng nhận xanh', patch: { cert: false } });
  if (chips.length === 0) return null;

  return (
    <ul className="flex flex-wrap gap-2" aria-label="Bộ lọc đang áp dụng">
      {chips.map((chip) => (
        <li key={chip.key}>
          <button
            type="button"
            onClick={() => onChange(chip.patch)}
            aria-label={`Bỏ lọc ${chip.label}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary-100 px-3 py-1.5 text-sm text-primary-900 hover:bg-primary-200"
          >
            {chip.label}
            <X className="size-4" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
