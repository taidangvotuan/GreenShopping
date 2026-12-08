'use client';

import { useQuery } from '@tanstack/react-query';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { useCurrentUser } from '../../auth-user/hooks/use-current-user';
import { StatCard } from '../../reports/components/stat-card';
import { greenPointApi, greenPointKey } from '../services/green-point-api';
import { transactionTypeLabels } from '../types';
import { PointRuleForm } from './point-rule-form';

const count = new Intl.NumberFormat('vi-VN');
const dateTime = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(value),
  );

/** UC-08 phía quản trị: quy tắc tích điểm có phiên bản, tổng điểm đã phát/tiêu và giao dịch gần nhất. */
export function GreenCoinsAdmin() {
  const { user } = useCurrentUser();
  const isAdmin = !!user?.roles.includes('ADMIN');
  const rules = useQuery({ queryKey: [...greenPointKey, 'rules'], queryFn: greenPointApi.rules });
  const summary = useQuery({ queryKey: [...greenPointKey, 'summary'], queryFn: greenPointApi.summary });
  const active = rules.data?.find((rule) => rule.isActive);

  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-primary-900">Green Coins</h1>
        <p className="mt-1 text-sm text-gray-600">
          Điểm chỉ cộng khi đơn con giao thành công; mỗi bút toán có khóa chống ghi trùng.
        </p>
      </header>
      <ErrorMessage error={rules.error ?? summary.error} />
      {summary.data && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Đã phát (tích điểm)" value={count.format(summary.data.totals.EARN)} />
          <StatCard label="Đã dùng khi thanh toán" value={count.format(Math.abs(summary.data.totals.SPEND))} />
          <StatCard
            label="Đã hoàn / thu hồi"
            value={`${count.format(summary.data.totals.REFUND)} / ${count.format(Math.abs(summary.data.totals.REVOKE))}`}
          />
          <StatCard
            label="Đang lưu hành"
            value={count.format(BigInt(summary.data.outstandingBalance))}
            hint={`${count.format(summary.data.accountsWithBalance)} tài khoản có điểm`}
          />
        </div>
      )}
      {active && (
        <div className="rounded-xl border border-primary-200 bg-primary-50 p-5 text-sm">
          <h2 className="font-semibold text-primary-900">Quy tắc đang áp dụng — phiên bản {active.version}</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>1 điểm cho mỗi {active.vndPerPoint.toLocaleString('vi-VN')} ₫ tiền hàng thực trả (sau voucher và điểm).</li>
            <li>Giao bằng xe máy điện: nhân {(active.greenMultiplierPct / 100).toLocaleString('vi-VN')}.</li>
            <li>Bao bì xanh: +{active.ecoPackagingBonus} điểm mỗi đơn con.</li>
            <li>Khi tiêu: 1 điểm = 100 ₫, trừ ngay lúc đặt hàng.</li>
          </ul>
        </div>
      )}
      {isAdmin && active && <PointRuleForm key={active.id} current={active} />}
      {!!rules.data?.length && (
        <section className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">Lịch sử phiên bản quy tắc</caption>
            <thead className="text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-2 font-medium">Phiên bản</th>
                <th className="px-4 py-2 text-right font-medium">₫/điểm</th>
                <th className="px-4 py-2 text-right font-medium">Giao xanh</th>
                <th className="px-4 py-2 text-right font-medium">Bao bì xanh</th>
                <th className="px-4 py-2 font-medium">Hiệu lực</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rules.data.map((rule) => (
                <tr key={rule.id} className="border-t border-gray-100">
                  <td className="px-4 py-2">
                    v{rule.version} {rule.isActive && <span className="text-primary-800">(đang dùng)</span>}
                  </td>
                  <td className="px-4 py-2 text-right">{rule.vndPerPoint.toLocaleString('vi-VN')}</td>
                  <td className="px-4 py-2 text-right">{rule.greenMultiplierPct}%</td>
                  <td className="px-4 py-2 text-right">+{rule.ecoPackagingBonus}</td>
                  <td className="px-4 py-2">
                    {dateTime(rule.effectiveFrom)} → {rule.effectiveTo ? dateTime(rule.effectiveTo) : 'nay'}
                    {rule.updatedBy ? ` · ${rule.updatedBy.fullName}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {!!summary.data?.recent.length && (
        <section className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">Giao dịch điểm gần nhất</caption>
            <tbody>
              {summary.data.recent.map((item) => (
                <tr key={item.id} className="border-t border-gray-100 align-top">
                  <td className="px-4 py-2 whitespace-nowrap text-gray-600">{dateTime(item.createdAt)}</td>
                  <td className="px-4 py-2">{item.user.fullName}</td>
                  <td className="px-4 py-2">{transactionTypeLabels[item.type]}</td>
                  <td className="px-4 py-2 text-gray-700">{item.note ?? '—'}</td>
                  <td className="px-4 py-2 text-right font-semibold tabular-nums">
                    {item.points > 0 ? '+' : ''}
                    {item.points.toLocaleString('vi-VN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </section>
  );
}
