import Link from 'next/link';
import { formatVnd } from '../../../shared/utils/currency.util';
import type { Product } from '../types';
import { FavoriteButton } from './favorite-button';
import { GreenLabels } from './green-label';

/**
 * Thẻ sản phẩm (Figma Screens/Catalog): ảnh vuông bo góc + nhãn xanh ở góc trên, tên shop, tên sản phẩm, giá,
 * nút tim. Nút tim nằm NGOÀI liên kết để bấm tim không mở trang chi tiết (không lồng phần tử tương tác).
 */
export function ProductCard({ product }: { product: Product }) {
  const href = `/products/${product.id}`;
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white transition hover:border-primary-300 hover:shadow-sm">
      <div className="relative">
        {/* Ảnh là lối tắt bằng chuột; trình đọc màn hình dùng liên kết ở tên sản phẩm */}
        <Link href={href} tabIndex={-1} aria-hidden className="block bg-primary-50">
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt=""
              width={600}
              height={600}
              loading="lazy"
              className="aspect-square w-full object-cover"
            />
          ) : (
            <div className="aspect-square w-full" />
          )}
        </Link>
        {/* Nhãn nằm ngoài liên kết aria-hidden để trình đọc màn hình vẫn đọc được chứng nhận */}
        <GreenLabels
          certifications={product.approvedCertifications}
          greenScore={product.greenScore}
          className="pointer-events-none absolute inset-x-2 top-2"
        />
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
        <Link
          href={`/shops/${product.shop.id}`}
          className="w-fit max-w-full truncate text-xs text-gray-600 hover:text-primary-800 hover:underline focus-visible:underline"
        >
          {product.shop.name}
        </Link>
        <h2 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-gray-900 sm:text-base sm:leading-6 sm:min-h-12">
          <Link href={href} className="hover:text-primary-800 focus-visible:underline focus-visible:outline-none">
            {product.name}
          </Link>
        </h2>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <p className="font-bold tabular-nums text-gray-900 sm:text-lg">{formatVnd(product.price)}</p>
          <FavoriteButton product={product} />
        </div>
      </div>
    </article>
  );
}

/** Khung chờ cùng kích thước thẻ thật → không xô lệch bố cục khi dữ liệu về. */
export function ProductCardSkeleton() {
  return (
    <div aria-hidden className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="aspect-square w-full animate-pulse bg-gray-100" />
      <div className="space-y-2 p-3 sm:p-4">
        <div className="h-3 w-1/3 animate-pulse rounded bg-gray-100" />
        <div className="h-4 w-4/5 animate-pulse rounded bg-gray-100" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-gray-100" />
        <div className="flex justify-between pt-2">
          <div className="h-5 w-20 animate-pulse rounded bg-gray-100" />
          <div className="h-5 w-10 animate-pulse rounded bg-gray-100" />
        </div>
      </div>
    </div>
  );
}
