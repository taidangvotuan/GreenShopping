'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { promotionApi } from '../services/promotion-api';
import { PromotionCard } from './promotion-card';

/** UC-18 — các mã ưu đãi đang hiệu lực (công khai); nhập mã ở bước thanh toán. */
export function PromotionList() {
  const promotions = useQuery({ queryKey: ['promotions', 'public'], queryFn: promotionApi.list });
  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-3xl font-bold">Ưu đãi đang áp dụng</h1>
        <p className="mt-1 text-sm text-gray-600">
          Nhập mã ở bước thanh toán. Có thể dùng cùng Green Coins (1 điểm = 100 ₫) trên cùng đơn.
        </p>
      </header>
      <ErrorMessage error={promotions.error} />
      {promotions.isPending && <p role="status">Đang tải ưu đãi…</p>}
      {promotions.data?.length === 0 && (
        <EmptyState title="Hiện chưa có ưu đãi" description="Quay lại sau nhé.">
          <Link href="/products" className="text-sm font-semibold text-primary-900 underline">
            Khám phá sản phẩm xanh
          </Link>
        </EmptyState>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {promotions.data?.map((promotion) => <PromotionCard key={promotion.id} promotion={promotion} />)}
      </div>
    </section>
  );
}
