'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { buildLoginUrl, canPurchase } from '../../../shared/lib/route-permissions';
import { useCurrentUser } from '../../auth-user';
import { QuantityPicker } from '../../cart-order/components/cart-item';
import {
  money,
  panel,
  primaryLink,
  secondaryLink,
} from '../../cart-order/components/checkout-summary';
import { cartApi, cartKey } from '../../cart-order/services/cart-api';
import { useProductDetail } from '../hooks/use-product-detail';
import type { ProductDetail as ProductDetailData } from '../types';
import { formatDateOnly } from '../../../shared/utils/date.util';
import { FavoriteButton } from './favorite-button';
import { CertificationList, GreenLabels } from './green-label';
import { claimTypeLabels } from './green-status';

/**
 * UC-04 + UC-09: chỉ thông tin xanh đã được Staff duyệt (và còn hiệu lực) — tuyên bố xanh, minh chứng theo tiêu chí,
 * cách tính Green Score đã công bố. Backend đã lọc; không có dữ liệu thì không hiển thị khối tương ứng.
 */
function GreenInformation({ product }: { product: ProductDetailData }) {
  const { greenClaims, greenEvidences, greenBreakdown } = product;
  if (!greenClaims.length && !greenEvidences.length && !greenBreakdown) return null;
  return (
    <div className="space-y-3 border-t border-gray-200 pt-4 text-sm">
      {greenClaims.length > 0 && (
        <section aria-labelledby="green-claims-title" className="space-y-2">
          <h2 id="green-claims-title" className="font-semibold">
            Tuyên bố xanh đã kiểm duyệt
          </h2>
          <ul className="space-y-2">
            {greenClaims.map((claim) => (
              <li key={claim.id} className="rounded-lg bg-primary-50 p-3">
                <p className="font-semibold text-primary-900">
                  {claimTypeLabels[claim.type]} · {claim.title}
                </p>
                <p className="text-gray-700">{claim.content}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {greenEvidences.length > 0 && (
        <section aria-labelledby="green-evidences-title" className="space-y-2">
          <h2 id="green-evidences-title" className="font-semibold">
            Minh chứng theo tiêu chí xanh
          </h2>
          <ul className="space-y-1">
            {greenEvidences.map((evidence) => (
              <li key={evidence.id} className="text-gray-700">
                <b className="text-primary-900">{evidence.criterionName}</b>
                {evidence.source && ` · ${evidence.source}`} · hiệu lực đến {formatDateOnly(evidence.validTo)}
                {evidence.description && <span className="block text-xs text-gray-600">{evidence.description}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {greenBreakdown && (
        <details className="rounded-lg border border-gray-200 p-3">
          <summary className="cursor-pointer font-semibold">Cách tính Green Score</summary>
          {greenEvidences.some((evidence) => evidence.source === 'Dữ liệu minh họa') && (
            <p className="mt-2 text-xs font-medium text-amber-800">Dữ liệu minh họa</p>
          )}
          <p className="mt-2 text-xs text-gray-600">
            Green Score bằng tổng điểm đóng góp của từng tiêu chí
            {greenBreakdown.ruleVersion ? ` · bộ tiêu chí phiên bản ${greenBreakdown.ruleVersion}` : ''}
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-gray-600">
                <tr>
                  <th scope="col" className="py-2 pr-3">Tiêu chí</th>
                  <th scope="col" className="p-2 text-right">Điểm</th>
                  <th scope="col" className="p-2 text-right">Trọng số</th>
                  <th scope="col" className="py-2 pl-2 text-right">Đóng góp</th>
                </tr>
              </thead>
              <tbody>
                {greenBreakdown.criteria.map((criterion) => (
                  <tr key={criterion.code} className="border-t border-gray-200">
                    <th scope="row" className="py-2 pr-3 font-medium">{criterion.name}</th>
                    <td className="p-2 text-right tabular-nums">{criterion.score.toLocaleString('vi-VN')}/100</td>
                    <td className="p-2 text-right tabular-nums">{criterion.weight.toLocaleString('vi-VN')}%</td>
                    <td className="py-2 pl-2 text-right tabular-nums">
                      {criterion.weightedScore.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} điểm
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

export function ProductDetail({ id }: { id: string }) {
  const product = useProductDetail(id);
  if (product.isPending) return <p role="status">Đang tải sản phẩm…</p>;
  if (product.isError) return <ErrorMessage error={product.error} />;
  return <ProductPurchase key={id} product={product.data} />;
}

function ProductPurchase({ product }: { product: ProductDetailData }) {
  const [quantity, setQuantity] = useState(1);
  // Ảnh theo product_image.sort_order (ảnh đầu là ảnh chính)
  const gallery = product.images.length
    ? product.images.map((image) => image.imageUrl)
    : product.imageUrl
      ? [product.imageUrl]
      : [];
  const [imageIndex, setImageIndex] = useState(0);
  const router = useRouter();
  const cache = useQueryClient();
  const add = useMutation({
    mutationFn: () => cartApi.add(product.id, quantity),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: cartKey });
      toast.success('Đã thêm vào giỏ hàng');
    },
  });
  const { user, isResolving } = useCurrentUser();
  const isCustomer = canPurchase(user?.roles);
  const loginHref = buildLoginUrl(`/products/${product.id}`);
  const buyNowHref = `/checkout?product=${product.id}&quantity=${quantity}`;
  const available = product.stock >= quantity;
  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-600">
        <Link href="/products" className="hover:underline">
          Khám phá
        </Link>
        {product.category && (
          <>
            {' / '}
            <Link
              href={`/products?category=${product.category.slug}`}
              className="hover:underline"
            >
              {product.category.name}
            </Link>
          </>
        )}{' '}
        / {product.name}
      </p>
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-[1.15fr_0.9fr_0.65fr]">
        <div>
          {gallery[imageIndex] && (
            <div className="relative">
              <img
                src={gallery[imageIndex]}
                alt={product.name}
                className="aspect-square w-full rounded-xl object-cover"
              />
              <GreenLabels
                certifications={product.approvedCertifications}
                greenScore={product.greenScore}
                max={3}
                className="pointer-events-none absolute inset-x-3 top-3"
              />
            </div>
          )}
          {gallery.length > 1 && (
            <div className="mt-3 flex gap-2">
              {gallery.map((image, index) => (
                <button
                  type="button"
                  key={image}
                  aria-pressed={imageIndex === index}
                  aria-label={`Ảnh ${index + 1}`}
                  className={`rounded-lg border-2 p-0.5 ${imageIndex === index ? 'border-primary-800' : 'border-gray-200'}`}
                  onClick={() => setImageIndex(index)}
                >
                  <img src={image} alt="" className="size-14 rounded object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-primary-800">
            <span>{product.shop.name}</span>
            <Link
              href={`/shops/${product.shop.id}`}
              aria-label={`Xem shop ${product.shop.name}`}
              className="inline-flex min-h-9 items-center rounded-lg border border-primary-300 px-3 hover:bg-primary-50"
            >
              Xem shop
            </Link>
          </div>
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-3xl font-bold">{product.name}</h1>
            <FavoriteButton product={product} className="mt-1" />
          </div>
          <p className="text-3xl font-bold">{money(product.price)}</p>
          <p className="text-gray-700">{product.description}</p>
          <div className="space-y-2 border-t border-gray-200 pt-4">
            <h2 className="text-sm font-semibold">Chứng nhận xanh đã được duyệt</h2>
            <CertificationList certifications={product.approvedCertifications} />
            {product.greenScore !== null && (
              <p className="text-sm text-gray-700">
                Green Score đã công bố: <b className="text-primary-900">{product.greenScore}/100</b>
              </p>
            )}
          </div>
          <GreenInformation product={product} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-4">
            <span className="text-sm">Số lượng · Còn {product.stock} sản phẩm</span>
            <QuantityPicker
              quantity={quantity}
              max={Math.min(product.stock, 99)}
              onChange={setQuantity}
            />
          </div>
        </section>
        <aside className={`${panel} h-fit space-y-3 md:col-span-2 lg:col-span-1`}>
          <h2 className="font-semibold">Lựa chọn của bạn</h2>
          <p className="text-sm text-gray-600">
            {quantity} × {money(product.price)}
          </p>
          <p className="border-y border-gray-200 py-3 text-2xl font-bold">
            {money(Number(product.price) * quantity)}
          </p>
          {isResolving ? (
            <p role="status" className="text-sm text-gray-600">
              Đang kiểm tra tài khoản…
            </p>
          ) : !user ? (
            // Figma Screens/ProductDetail/Guest: không cho thêm giỏ / mua, dẫn sang Đăng nhập.
            // Backend vẫn chặn độc lập: /cart, /checkout yêu cầu JWT + role CUSTOMER.
            <div className="space-y-2 rounded-lg bg-primary-100 p-3">
              <p className="text-sm text-primary-900">Đăng nhập để thêm vào giỏ hàng và đặt mua.</p>
              <button
                type="button"
                className={`${primaryLink} w-full`}
                onClick={() => router.push(loginHref)}
              >
                Đăng nhập để mua hàng
              </button>
              <Link href="/register" className={`${secondaryLink} w-full`}>
                Đăng ký
              </Link>
            </div>
          ) : !isCustomer ? (
            <>
              <Button fullWidth disabled aria-describedby="purchase-role-note">
                Thêm vào giỏ
              </Button>
              <Button fullWidth variant="outline" disabled aria-describedby="purchase-role-note">
                Mua ngay
              </Button>
              <p id="purchase-role-note" role="note" className="text-sm text-gray-600">
                Chỉ tài khoản Khách hàng mới có thể mua hàng.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-gray-600">
                Ưu đãi, Điểm xanh và phí giao được tính khi xác nhận đơn.
              </p>
              <Button
                fullWidth
                isLoading={add.isPending}
                disabled={!available}
                onClick={() => add.mutate()}
              >
                Thêm vào giỏ
              </Button>
              {available ? (
                <Link href={buyNowHref} className={`${secondaryLink} w-full`}>
                  Mua ngay
                </Link>
              ) : (
                <>
                  <Button fullWidth variant="outline" disabled>
                    Mua ngay
                  </Button>
                  <p role="status" className="text-sm text-red-700">
                    Sản phẩm đã hết hàng.
                  </p>
                </>
              )}
              <ErrorMessage error={add.error} />
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
