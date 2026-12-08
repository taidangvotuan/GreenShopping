'use client';

import { useQuery } from '@tanstack/react-query';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { formatCo2 } from '../carbon-format';
import { carbonApi } from '../services/carbon-api';

const decimal = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

/** Bao bì (Eco-Packaging, nạp bằng seed — không có màn hình sửa) và bộ hệ số Carbon Footprint công khai. */
export function CarbonFactorTable() {
  const factors = useQuery({ queryKey: ['carbon', 'factors'], queryFn: carbonApi.factors });
  const data = factors.data;
  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-primary-900">Bao bì &amp; hệ số CO2e</h1>
        <p className="mt-1 text-sm text-gray-600">
          Danh sách bao bì và hệ số được nạp bằng dữ liệu cấu hình; đổi hệ số phải tăng phiên bản để snapshot cũ của
          đơn hàng không bị tính lại.
        </p>
      </header>
      <ErrorMessage error={factors.error} />
      {factors.isPending && <p role="status">Đang tải hệ số…</p>}
      {data && (
        <>
          <div className="rounded-xl border border-primary-200 bg-primary-50 p-4 text-sm">
            <p className="font-semibold text-primary-900">Công thức (bộ hệ số {data.version})</p>
            <p className="mt-1 font-mono">{data.formula}</p>
            <p className="mt-2 text-gray-700">
              W: tổng khối lượng (món chưa khai báo tính {data.defaultItemWeightGrams.toLocaleString('vi-VN')} g) · D:
              quãng đường theo cặp tỉnh gửi–nhận · EF_mode = phát thải phương tiện ÷ tải bình quân {data.assumedLoadKg}{' '}
              kg/chuyến · EF_pack: phát thải một kiện bao bì. Ước lượng tham khảo để so sánh các lựa chọn.
            </p>
          </div>
          <section className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="px-4 pt-4 text-left font-semibold">Bao bì khách chọn khi đặt hàng</caption>
              <thead className="text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Mã</th>
                  <th className="px-4 py-2 font-medium">Tên</th>
                  <th className="px-4 py-2 text-right font-medium">EF_pack</th>
                  <th className="px-4 py-2 font-medium">Loại</th>
                </tr>
              </thead>
              <tbody>
                {data.packaging.map((option) => (
                  <tr key={option.code} className="border-t border-gray-100 align-top">
                    <td className="px-4 py-2 font-mono text-xs">{option.code}</td>
                    <td className="px-4 py-2">
                      <p className="font-medium">{option.name}</p>
                      {option.description && <p className="text-gray-600">{option.description}</p>}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatCo2(option.emissionGrams)}</td>
                    <td className="px-4 py-2">
                      {option.isDefault ? 'Mặc định (mốc so sánh)' : option.isEco ? 'Bao bì xanh' : 'Thông thường'}
                      {!option.isActive && ' · ngừng dùng'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="px-4 pt-4 text-left font-semibold">Phương thức giao hàng</caption>
              <thead className="text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Phương thức</th>
                  <th className="px-4 py-2 text-right font-medium">g CO2e/km</th>
                  <th className="px-4 py-2 text-right font-medium">EF_mode (g/kg·km)</th>
                  <th className="px-4 py-2 font-medium">Nguồn</th>
                </tr>
              </thead>
              <tbody>
                {data.shippingModes.map((mode) => (
                  <tr key={mode.method} className="border-t border-gray-100 align-top">
                    <td className="px-4 py-2">{mode.label}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{decimal.format(mode.vehicleGramsPerKm)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{decimal.format(mode.gramsPerKgKm)}</td>
                    <td className="px-4 py-2 text-gray-700">{mode.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="w-full min-w-[24rem] text-left text-sm">
              <caption className="px-4 pt-4 text-left font-semibold">Quãng đường ước lượng (D)</caption>
              <tbody>
                {data.distanceBands.map((band) => (
                  <tr key={band.band} className="border-t border-gray-100">
                    <td className="px-4 py-2">{band.label}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{band.km.toLocaleString('vi-VN')} km</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </section>
  );
}
