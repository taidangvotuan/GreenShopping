'use client';

import { ArrowUpDown, BadgeCheck, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../../shared/utils/cn.util';
import { activeFilterCount, SORT_OPTIONS, type CatalogFilters } from '../filter-params';
import type { CategoryFacet, ProductFacets, ProductSort } from '../types';

type Patch = Partial<CatalogFilters>;

const optionRow =
  'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-primary-50 has-[:disabled]:cursor-not-allowed has-[:disabled]:text-gray-400 has-[:disabled]:hover:bg-transparent has-[:checked]:bg-primary-50 has-[:checked]:font-semibold has-[:checked]:text-primary-900 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500';

/** Một mục trong nhóm chọn nhiều; `parentSlug` khác null = danh mục con (đã gồm trong danh mục cha). */
interface FacetOption {
  slug: string;
  label: string;
  count: number;
  parentSlug: string | null;
}

/** Danh mục cha trước, danh mục con thụt vào ngay dưới cha (danh mục 2 cấp). */
function categoryOptions(categories: CategoryFacet[]): FacetOption[] {
  const roots = categories.filter((category) => !category.parentId);
  const toOption = (category: CategoryFacet, parentSlug: string | null): FacetOption => ({
    slug: category.slug,
    label: category.name,
    count: category.productCount,
    parentSlug,
  });
  return roots.flatMap((root) => [
    toOption(root, null),
    ...categories.filter((category) => category.parentId === root.id).map((category) => toOption(category, root.slug)),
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

function CheckboxOption({
  label,
  count,
  checked,
  indeterminate = false,
  disabled = false,
  title,
  indent = false,
  onToggle,
}: {
  label: string;
  count?: number;
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  title?: string;
  indent?: boolean;
  onToggle: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  // `indeterminate` chỉ đặt được qua DOM (không có thuộc tính HTML tương ứng)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <label className={cn(optionRow, indent && 'ml-4')} title={title}>
      <span className="flex min-w-0 items-center gap-2">
        <input
          ref={ref}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
          className="size-4 shrink-0 accent-primary-800"
        />
        <span className="truncate">{label}</span>
      </span>
      {count !== undefined && <span className="text-xs tabular-nums text-gray-500">{count}</span>}
    </label>
  );
}

/**
 * Nhóm ô vuông chọn nhiều (OR trong nhóm). `selected` rỗng = không lọc = "Tất cả" → mọi ô đều được tích.
 * - Bỏ tích một ô khi đang "Tất cả" → giữ lại các mục còn lại.
 * - Tích đủ mọi mục → chuẩn hóa về "Tất cả" (URL gọn, gồm cả mục mới thêm sau này).
 * - Bỏ tích "Tất cả" hoặc bỏ tích mục cuối cùng → không ô nào được tích (vẫn hiển thị mọi sản phẩm,
 *   như các sàn TMĐT: chưa chọn gì = không lọc) để người dùng tích riêng mục mình cần.
 * - Danh mục con nằm trong danh mục cha: khi cha được tích, con hiện tích sẵn và bị khóa.
 */
function MultiSelectGroup({
  title,
  allLabel,
  options,
  selected,
  onChange,
}: {
  title: string;
  allLabel: string;
  options: FacetOption[] | undefined;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [cleared, setCleared] = useState(false);
  const none = cleared && selected.length === 0;
  const all = selected.length === 0 && !none;
  const chosen = new Set(selected);
  const roots = (options ?? []).filter((option) => !option.parentSlug);
  const parentOf = new Map((options ?? []).map((option) => [option.slug, option.parentSlug]));

  const lockedByParent = (option: FacetOption) =>
    option.parentSlug !== null && (all || chosen.has(option.parentSlug));
  const isChecked = (option: FacetOption) => all || chosen.has(option.slug) || lockedByParent(option);

  function commit(next: string[]) {
    const coversAll = roots.length > 0 && roots.every((root) => next.includes(root.slug));
    setCleared(!coversAll && next.length === 0);
    onChange(coversAll ? [] : next);
  }

  function toggle(option: FacetOption) {
    if (isChecked(option)) {
      const base = all ? roots.map((root) => root.slug) : selected;
      commit(base.filter((slug) => slug !== option.slug && parentOf.get(slug) !== option.slug));
    } else {
      // Tích danh mục cha → bỏ các danh mục con đã chọn riêng (đã gồm trong cha)
      commit([...selected.filter((slug) => parentOf.get(slug) !== option.slug), option.slug]);
    }
  }

  function toggleAll() {
    if (all) {
      setCleared(true);
    } else {
      setCleared(false);
      if (selected.length > 0) onChange([]);
    }
  }

  return (
    <Section title={title}>
      <div className="space-y-0.5">
        <CheckboxOption
          label={allLabel}
          checked={all}
          indeterminate={!all && !none}
          onToggle={toggleAll}
        />
        {options ? (
          options.map((option) => {
            const checked = isChecked(option);
            const locked = lockedByParent(option);
            return (
              <CheckboxOption
                key={option.slug}
                label={option.label}
                count={option.count}
                indent={option.parentSlug !== null}
                checked={checked}
                // Mục 0 sản phẩm theo bộ lọc hiện tại: khóa để không dẫn vào ngõ cụt (trừ khi đang được chọn)
                disabled={locked || (option.count === 0 && !checked)}
                title={locked ? 'Đã gồm trong danh mục cha' : undefined}
                onToggle={() => toggle(option)}
              />
            );
          })
        ) : (
          <FacetSkeleton />
        )}
      </div>
      {none && (
        <p className="mt-1 px-2 text-xs text-gray-500">Chưa chọn mục nào — đang hiển thị tất cả.</p>
      )}
    </Section>
  );
}

/**
 * Bộ lọc (Figma Screens/Catalog): sidebar trái trên desktop; trên mobile là panel gập/mở bằng nút "Bộ lọc"
 * của ProductToolbar (cùng một phần tử, ẩn/hiện bằng CSS → không nhân đôi các nhóm lựa chọn).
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
  const active = activeFilterCount(filters);
  // Đổi key sau "Xóa bộ lọc" → các nhóm chọn nhiều quay về trạng thái "Tất cả" được tích
  const [resetKey, setResetKey] = useState(0);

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
          onClick={() => {
            setResetKey((key) => key + 1);
            onReset();
          }}
          disabled={active === 0}
          className="text-sm font-medium text-primary-800 hover:underline disabled:cursor-not-allowed disabled:text-gray-400 disabled:no-underline"
        >
          Xóa bộ lọc
        </button>
      </div>
      <p className="text-sm text-gray-600" aria-live="polite">
        {total === undefined ? 'Đang đếm kết quả…' : `${total.toLocaleString('vi-VN')} sản phẩm phù hợp`}
      </p>

      <MultiSelectGroup
        key={`category-${resetKey}`}
        title="Danh mục"
        allLabel="Tất cả danh mục"
        options={facets && categoryOptions(facets.categories)}
        selected={filters.category}
        onChange={(category) => onChange({ category })}
      />

      <MultiSelectGroup
        key={`shop-${resetKey}`}
        title="Cửa hàng"
        allLabel="Tất cả cửa hàng"
        options={facets?.shops.map((shop) => ({
          slug: shop.slug,
          label: shop.name,
          count: shop.productCount,
          parentSlug: null,
        }))}
        selected={filters.shop}
        onChange={(shop) => onChange({ shop })}
      />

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
  for (const slug of filters.category) {
    const name = facets?.categories.find((c) => c.slug === slug)?.name ?? slug;
    chips.push({
      key: `category-${slug}`,
      label: name,
      patch: { category: filters.category.filter((item) => item !== slug) },
    });
  }
  for (const slug of filters.shop) {
    const name = facets?.shops.find((shop) => shop.slug === slug)?.name ?? slug;
    chips.push({ key: `shop-${slug}`, label: name, patch: { shop: filters.shop.filter((item) => item !== slug) } });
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
