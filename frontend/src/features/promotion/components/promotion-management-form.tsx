'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { EmptyState } from '../../../shared/components/feedback/empty-state';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { DateInput } from '../../../shared/components/ui/date-input';
import { Input } from '../../../shared/components/ui/input';
import { SearchInput } from '../../../shared/components/ui/search-input';
import { matchesSearch } from '../../../shared/utils/search.util';
import { dateTime, money, panel } from '../../cart-order/components/checkout-summary';
import { StatusBadge } from '../../cart-order/components/order-status-timeline';
import { promotionApi, promotionsKey } from '../services/promotion-api';
import type { Promotion, PromotionInput } from '../types';
import { promotionValue } from './promotion-code-input';
import { PromotionConditions } from './promotion-conditions';

const manageKey = ['manage-promotions'];
const toLocalInput = (date: string) =>
  new Date(Date.parse(date) + 7 * 60 * 60_000).toISOString().slice(0, 16);

function promotionStatus({ active, startsAt, endsAt }: Promotion) {
  if (!active) return { label: 'Đã tắt', tone: 'neutral' } as const;
  if (Date.parse(endsAt) <= Date.now()) return { label: 'Hết hạn', tone: 'neutral' } as const;
  if (Date.parse(startsAt) > Date.now()) return { label: 'Sắp áp dụng', tone: 'amber' } as const;
  return { label: 'Đang áp dụng', tone: 'green' } as const;
}

export function PromotionManagement() {
  const cache = useQueryClient();
  const [editing, setEditing] = useState<Promotion | 'new' | null>(null);
  const query = useQuery({ queryKey: manageKey, queryFn: promotionApi.manage });
  const [search, setSearch] = useState('');
  const found = query.data?.filter((promotion) =>
    matchesSearch(search, promotion.code, promotion.name, promotionStatus(promotion).label),
  );
  const refresh = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: manageKey }),
      cache.invalidateQueries({ queryKey: promotionsKey }),
      cache.invalidateQueries({ queryKey: ['shopping', 'quote'] }),
    ]);

  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Quản lý ưu đãi</h1>
          <p className="mt-1 text-sm text-gray-600">
            Voucher áp dụng cho tiền hàng trước phí giao và Điểm xanh.
          </p>
        </div>
        <Button className="bg-primary-900" onClick={() => setEditing('new')}>
          Thêm voucher
        </Button>
      </header>
      {editing && (
        <PromotionForm
          key={editing === 'new' ? 'new' : editing.id}
          promotion={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSave={async () => {
            await refresh();
            setEditing(null);
          }}
        />
      )}
      {query.isPending && <p role="status">Đang tải voucher…</p>}
      <ErrorMessage error={query.error} />
      {query.data?.length === 0 && <p>Chưa có voucher. Chọn “Thêm voucher” để bắt đầu.</p>}
      {!!query.data?.length && (
        <div className="max-w-xl">
          <SearchInput
            label="Tìm voucher"
            placeholder="Mã, tên ưu đãi hoặc trạng thái"
            value={search}
            onSearch={setSearch}
          />
        </div>
      )}
      {!!query.data?.length && found?.length === 0 && (
        <EmptyState title="Không tìm thấy voucher phù hợp" description="Kiểm tra lại từ khóa." />
      )}
      {!!found?.length && (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[55rem] text-left text-sm">
            <thead className="bg-gray-100 text-gray-700">
              <tr>
                {[
                  'Voucher',
                  'Giá trị giảm',
                  'Đơn tối thiểu',
                  'Điều kiện áp dụng',
                  'Hiệu lực',
                  'Trạng thái',
                  'Thao tác',
                ].map((title) => (
                  <th key={title} scope="col" className="p-3">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {found.map((promotion) => {
                const status = promotionStatus(promotion);
                return (
                  <tr key={promotion.id} className="border-t border-gray-100">
                    <td className="p-3">
                      <strong>{promotion.code}</strong>
                      <p className="text-xs text-gray-600">{promotion.name}</p>
                    </td>
                    <td className="p-3">{promotionValue(promotion)}</td>
                    <td className="p-3">{money(promotion.minSubtotal)}</td>
                    <td className="p-3">
                      <PromotionConditions promotion={promotion} />
                    </td>
                    <td className="p-3">
                      {dateTime(promotion.startsAt)}
                      <br />
                      đến {dateTime(promotion.endsAt)}
                    </td>
                    <td className="p-3">
                      <StatusBadge label={status.label} tone={status.tone} />
                    </td>
                    <td className="p-3">
                      <Button variant="outline" size="sm" onClick={() => setEditing(promotion)}>
                        Chỉnh sửa
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function PromotionForm({
  promotion,
  onClose,
  onSave,
}: {
  promotion?: Promotion;
  onClose: () => void;
  onSave: () => Promise<void>;
}) {
  const [type, setType] = useState<PromotionInput['type']>(promotion?.type ?? 'FIXED');
  const [eligibility, setEligibility] = useState<PromotionInput['eligibility']>(
    promotion?.eligibility ?? 'ALL',
  );
  const [validation, setValidation] = useState('');
  const save = useMutation({
    mutationFn: (data: PromotionInput) => promotionApi.save(data, promotion?.id),
    onSuccess: onSave,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    // DateInput đặt giá trị ISO "yyyy-mm-ddTHH:mm" vào input ẩn; gõ chưa đủ thì còn nguyên chuỗi dd/mm/yyyy
    const localDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    if (!localDateTime.test(value('startsAt')) || !localDateTime.test(value('endsAt'))) {
      setValidation('Nhập thời điểm bắt đầu và kết thúc theo dạng dd/mm/yyyy hh:mm (năm 4 chữ số).');
      return;
    }
    const starts = new Date(`${value('startsAt')}+07:00`);
    const ends = new Date(`${value('endsAt')}+07:00`);
    if (!Number.isFinite(starts.getTime()) || !Number.isFinite(ends.getTime()) || ends <= starts) {
      setValidation('Thời điểm kết thúc phải sau thời điểm bắt đầu.');
      return;
    }
    setValidation('');
    save.mutate({
      code: value('code'),
      name: value('name'),
      type,
      value: Number(value('value')),
      minSubtotal: Number(value('minSubtotal')),
      minGreenScore: value('minGreenScore') ? Number(value('minGreenScore')) : null,
      maxDiscount: type === 'PERCENT' && value('maxDiscount') ? Number(value('maxDiscount')) : null,
      eligibility,
      minReferrals: eligibility === 'REFERRER' ? Number(value('minReferrals')) : 1,
      perUserLimit: Number(value('perUserLimit')),
      startsAt: starts.toISOString(),
      endsAt: ends.toISOString(),
      active: fields.has('active'),
    });
  }

  return (
    <form onSubmit={submit} className={`${panel} space-y-5`}>
      <h2 className="text-lg font-semibold">
        {promotion ? `Chỉnh sửa ${promotion.code}` : 'Thêm voucher'}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Input
          required
          label="Mã voucher"
          name="code"
          maxLength={32}
          defaultValue={promotion?.code}
        />
        <Input
          required
          label="Tên ưu đãi"
          name="name"
          minLength={2}
          maxLength={150}
          defaultValue={promotion?.name}
        />
        <label className="block space-y-1.5 text-sm font-medium">
          Loại voucher
          <select
            className="mt-1.5 block h-10 w-full rounded-lg border border-gray-300 bg-white px-3"
            value={type}
            onChange={(event) => setType(event.target.value as PromotionInput['type'])}
          >
            <option value="FIXED">Giảm số tiền cố định</option>
            <option value="PERCENT">Giảm phần trăm</option>
          </select>
        </label>
        <Input
          key={type}
          required
          label={type === 'FIXED' ? 'Số tiền giảm (₫)' : 'Phần trăm giảm'}
          type="number"
          name="value"
          min={1}
          max={type === 'FIXED' ? 999_999_999_999 : 100}
          defaultValue={promotion?.type === type ? promotion.value : undefined}
        />
        <Input
          required
          label="Tiền hàng tối thiểu (₫)"
          type="number"
          name="minSubtotal"
          min={0}
          max={999_999_999_999}
          defaultValue={promotion?.minSubtotal ?? '0'}
        />
        {type === 'PERCENT' && (
          <Input
            label="Mức giảm tối đa (₫)"
            type="number"
            name="maxDiscount"
            min={1}
            max={999_999_999_999}
            defaultValue={promotion?.maxDiscount ?? ''}
          />
        )}
        <DateInput
          required
          withTime
          label="Bắt đầu (giờ Việt Nam)"
          name="startsAt"
          defaultValue={promotion ? toLocalInput(promotion.startsAt) : ''}
        />
        <DateInput
          required
          withTime
          label="Kết thúc (giờ Việt Nam)"
          name="endsAt"
          defaultValue={promotion ? toLocalInput(promotion.endsAt) : ''}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            className="size-4 accent-primary-800"
            type="checkbox"
            name="active"
            defaultChecked={promotion?.active ?? true}
          />{' '}
          Bật voucher
        </label>
      </div>
      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-3 font-semibold">Điều kiện áp dụng</legend>
        <label className="block text-sm font-semibold text-gray-900">
          Đối tượng áp dụng
          <select
            className="mt-1.5 block h-11 w-full rounded-lg border border-gray-300 bg-white px-3 font-normal"
            value={eligibility}
            onChange={(event) => setEligibility(event.target.value as PromotionInput['eligibility'])}
          >
            <option value="ALL">Tất cả tài khoản</option>
            <option value="NEW_CUSTOMER">Khách chưa có đơn hàng còn hiệu lực</option>
            <option value="REFERRER">Người đã mời bạn thành công</option>
          </select>
        </label>
        <Input
          required
          label="Số lượt tối đa mỗi tài khoản"
          name="perUserLimit"
          type="number"
          min={1}
          max={2_147_483_647}
          defaultValue={promotion?.perUserLimit ?? 1}
        />
        {eligibility === 'REFERRER' && (
          <Input
            required
            label="Số bạn cần mời tối thiểu"
            name="minReferrals"
            type="number"
            min={1}
            max={2_147_483_647}
            defaultValue={promotion?.minReferrals ?? 1}
            hint="Mỗi người được tính khi nhận thành công đơn hàng đầu tiên."
          />
        )}
        <Input
          label="Green Score tối thiểu (không bắt buộc)"
          name="minGreenScore"
          type="number"
          inputMode="decimal"
          min={0}
          max={100}
          step={0.01}
          defaultValue={promotion?.minGreenScore ?? ''}
          placeholder="0–100"
          hint="Ít nhất một sản phẩm trong đơn phải có Green Score công khai đạt mức này. Để trống để bỏ điều kiện."
          onInvalid={(event) =>
            event.currentTarget.setCustomValidity('Nhập điểm từ 0 đến 100, tối đa 2 chữ số thập phân.')
          }
          onInput={(event) => event.currentTarget.setCustomValidity('')}
        />
      </fieldset>
      {validation && (
        <p role="alert" className="text-sm text-red-700">
          {validation}
        </p>
      )}
      <ErrorMessage error={save.error} />
      <div className="flex gap-2">
        <Button type="submit" className="bg-primary-900" isLoading={save.isPending}>
          Lưu voucher
        </Button>
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>
          Hủy
        </Button>
      </div>
    </form>
  );
}
