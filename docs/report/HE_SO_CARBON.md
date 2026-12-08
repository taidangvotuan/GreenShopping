# Hệ số Carbon Footprint — công thức, nguồn và giả định

Tài liệu cho mục **2.1.4 Carbon Footprint** (Chương 2) và câu hỏi phản biện số 7–8. Bộ hệ số trong mã nguồn:
`backend/src/modules/shipment-carbon/carbon/carbon-factors.ts`, phiên bản **`2026.12-v1`** (ghi vào cột
`carbon_metric.factor_version` của từng đơn con). Xem trực tiếp trên hệ thống: trang Admin **Bao bì & hệ số CO2e**
(`/admin/packaging`) hoặc API công khai `GET /api/carbon/factors`.

## 1. Công thức

Cho mỗi đơn con (Sub-order):

```
E_sub = W/1000 · D · EF_mode + EF_pack            (gram CO2e)
ΔE    = E_baseline − E_sub                         (gram CO2e tiết kiệm)
E_baseline = W/1000 · D · EF_STANDARD + EF_pack(bao bì mặc định)
```

| Ký hiệu | Ý nghĩa | Cách hệ thống lấy giá trị |
|---|---|---|
| W | Tổng khối lượng vận chuyển (gram) | Tổng `product.weight_grams × số lượng`. Món chưa khai báo khối lượng dùng **500 g** và đánh dấu `weight_estimated = true` |
| D | Quãng đường ước lượng (km) | Theo cặp tỉnh gửi (`shop.province`) – nhận (`master_order.province`), xem mục 3 |
| EF_mode | g CO2e cho 1 kg hàng đi 1 km | Phát thải phương tiện (g/km) ÷ tải trọng bình quân một chuyến (20 kg) |
| EF_pack | g CO2e cho một kiện bao bì | `packaging_option.emission_g_co2e` |

Snapshot được chụp **lúc đặt hàng** (bảng `carbon_metric`); đổi hệ số không tính lại đơn cũ (cùng nguyên tắc phiên bản
hóa với Green Score).

## 2. Hệ số phương thức giao hàng

| Phương thức | Phát thải phương tiện | EF_mode (g/kg·km) | Nguồn / căn cứ |
|---|---|---|---|
| STANDARD — xe máy xăng | 114 g CO2e/km | 5,70 | UK Government GHG Conversion Factors (DESNZ), nhóm *Passenger vehicles → Motorbike, Average*: các bản 2023–2025 nằm trong khoảng 0,1137–0,1155 kg CO2e/km; nhóm làm tròn 0,114 |
| GREEN — xe máy điện | 17,0 g CO2e/km | 0,85 | 0,025 kWh/km (giả định của nhóm, gồm hao hụt sạc và chở hàng) × 0,681 kg CO2e/kWh — hệ số lưới điện Việt Nam năm 2024 do ĐH Bách khoa Hà Nội phối hợp Bộ Nông nghiệp và Môi trường ước tính (VietnamNews) |

Giả định chung: **tải trọng bình quân 20 kg/chuyến** để phân bổ phát thải của một chuyến xe cho từng kg hàng.

> Việc cần làm của nhóm trước khi nộp: mở bảng tính *Conversion factors 2025 – full set* trên GOV.UK, tab
> *Passenger vehicles*, chép đúng giá trị *Motorbike – Average* (cột kg CO2e/km) vào Chương 2. Nếu số khác 0,114 đáng
> kể, sửa `PETROL_MOTORBIKE_G_PER_KM` và tăng `CARBON_FACTOR_VERSION`.

## 3. Quãng đường ước lượng (D)

| Nhóm cặp tỉnh | D | Ví dụ |
|---|---|---|
| Cùng tỉnh/thành (`SAME_PROVINCE`) | 20 km | Shop ở TP Hồ Chí Minh giao trong TP Hồ Chí Minh |
| Cùng vùng (`SAME_REGION`) | 150 km | Hà Nội → Bắc Ninh |
| Khác vùng (`OTHER_REGION`) | 1.000 km | Hà Nội → Cần Thơ |

- Ba vùng Bắc / Trung / Nam theo **34 đơn vị hành chính cấp tỉnh từ 01/07/2025** (Nghị quyết 202/2025/QH15); tên tỉnh
  cũ trước sáp nhập được quy về tỉnh mới (vd. "Bình Dương" ≡ TP Hồ Chí Minh, "Quảng Nam" ≡ Đà Nẵng).
- Tên tỉnh nhập tự do được chuẩn hóa (bỏ dấu, bỏ tiền tố "Tỉnh/Thành phố/TP"). Không nhận ra tên hoặc shop chưa khai
  báo tỉnh → dùng mức trung bình **cùng vùng** (không thổi phồng, không đánh giá thấp).
- Chia theo vùng giữ đúng thứ tự gần < xa mà không phụ thuộc dịch vụ bản đồ. Thay bằng API khoảng cách thật chỉ cần
  đổi hàm `estimateDistance` (`carbon-calculator.service.ts`).

## 4. Hệ số bao bì (EF_pack) — GIÁ TRỊ MINH HỌA

| Mã | Bao bì | EF_pack | Cách ước lượng |
|---|---|---|---|
| `STANDARD_BOX` (mặc định, mốc so sánh) | Hộp carton mới, chèn nilon/xốp | 170 g | ~150 g carton nguyên sinh × ~0,8 kg CO2e/kg + ~20 g nhựa × ~2,5 kg CO2e/kg |
| `RECYCLED_PAPER` (xanh) | Hộp giấy tái chế, chèn giấy vụn | 70 g | ~150 g carton tái chế × ~0,45 kg CO2e/kg |
| `REUSABLE_BAG` (xanh) | Túi giao hàng tái sử dụng | 25 g | Phát thải chế tạo túi bền chia cho ~20 lượt giao |

> Nhóm **chưa xác nhận được nguồn công khai** cho hệ số vật liệu bao bì (lượt tìm trên bộ hệ số DESNZ không trả về
> bảng *Material use*). Trong báo cáo phải ghi rõ đây là **giá trị minh họa** và nêu cách ước lượng; nếu kịp, tra tab
> *Material use* (Paper and board / Plastics, cột closed-loop) của bộ DESNZ để thay số và tăng phiên bản hệ số.

## 5. Ví dụ tính (khớp unit test `carbon-calculator.spec.ts`, ca 1–2)

Đơn con 2 × bình giữ nhiệt 400 g + 1 xà phòng 120 g → W = 920 g; shop và người nhận cùng TP Hồ Chí Minh → D = 20 km.

| Lựa chọn | Vận chuyển | Bao bì | Tổng |
|---|---|---|---|
| Giao tiêu chuẩn + hộp carton mới (mốc) | 0,92 × 20 × 5,70 = 104,9 ≈ 105 g | 170 g | **275 g** |
| Xe máy điện + hộp giấy tái chế | 0,92 × 20 × 0,85 = 15,6 ≈ 16 g | 70 g | **86 g** |

Tiết kiệm ΔE = 275 − 86 = **189 g CO2e (≈ 69%)**.

## 6. Giới hạn (đưa vào mục 5.2 Hạn chế)

- Ước lượng tham khảo để **so sánh tương đối** giữa các lựa chọn giao hàng và bao bì; không phải kiểm kê khí nhà kính
  hay chứng nhận carbon.
- Không tính chặng trung chuyển (xe tải liên tỉnh), quãng đường thực, tải trọng thực từng chuyến, vòng đời sản phẩm.
- Hệ số xe máy xăng lấy từ bộ hệ số của Vương quốc Anh; hệ số lưới điện là ước tính năm 2024 của Việt Nam.
- Hệ số bao bì là giá trị minh họa (mục 4).

## Nguồn

- UK Government, *Greenhouse gas reporting: conversion factors 2024* —
  https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024
- DESNZ, *2025 GHG conversion factors – methodology paper* —
  https://assets.publishing.service.gov.uk/media/6846b0870392ed9b784c0187/2025-GHG-CF-methodology-paper.pdf
- Energy Saving Trust, *Car/van GHG kWh calculations* (dẫn hệ số motorbike trung bình 0,11551 kg CO2e/km theo bộ 2025) —
  https://fleetdecarbonisationtoolkit.energysavingtrust.org.uk/t/decarbonisation-strategy/emissions-calculated/car-van-ghg-kwh-calculations-2/
- VietnamNews, *Study shows coal power dominant as Việt Nam's grid emissions climbed in 2024* (hệ số lưới 2024 ≈ 0,681
  tCO2e/MWh, tăng 3,2% so với 2023) —
  https://vietnamnews.vn/environment/1716087/study-shows-coal-power-dominant-as-viet-nam-s-grid-emissions-climbed-in-2024.html
