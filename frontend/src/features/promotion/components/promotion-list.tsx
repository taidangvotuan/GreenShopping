'use client';

import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { SearchInput } from '../../../shared/components/ui/search-input';
import { matchesSearch } from '../../../shared/utils/search.util';
import { usePromotions } from '../hooks/use-promotions';
import { PromotionCard } from './promotion-card';

/** UC-18 — các mã ưu đãi đang hiệu lực (công khai); nhập mã ở bước thanh toán. */
export function PromotionList() {
  const promotions = usePromotions();
  const [search, setSearch] = useState('');
  const found = promotions.data?.filter(({ code, name }) => matchesSearch(search, code, name));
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
      {!!promotions.data?.length && (
        <div className="max-w-xl">
          <SearchInput label="Tìm ưu đãi" placeholder="Mã hoặc tên ưu đãi" value={search} onSearch={setSearch} />
        </div>
      )}
      {!!promotions.data?.length && found?.length === 0 && (
        <EmptyState title="Không tìm thấy ưu đãi phù hợp" description="Kiểm tra lại mã hoặc tên ưu đãi." />
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {found?.map((promotion) => <PromotionCard key={promotion.id} promotion={promotion} />)}
      </div>
    </section>
  );
}
