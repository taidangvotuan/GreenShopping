# Nước rút 12 ngày — tình trạng thực hiện

Đối chiếu với "Green Shopping – Đánh giá phản biện & Kế hoạch nước rút 12 ngày" (08/12/2026), mục 2.2–2.4. Toàn bộ
phần **mã nguồn** của Day 1–8 (cả việc của Tuấn Tài và Thái Bình) đã làm trên nhánh `chore/migrate-e2e-test-db`
(chưa push); phần **báo cáo** có bản nháp Markdown trong thư mục này; phần còn lại là việc của nhóm (đánh dấu 👥).

Kiểm thử ngày 08/12 (số liệu tại thời điểm đó; số hiện hành ở Bảng 4.3, Chương 4): `npm run test:unit` 35 suite / 344 ca đạt; `npm run test:e2e:db` 6 suite / 132 ca đạt;
`next build` thành công toàn bộ route; oxlint không có cảnh báo mới.

## Theo ngày

| Ngày | Hạng mục | Trạng thái | Ở đâu |
|---|---|---|---|
| Day 1 | Migration PackagingOption, CarbonMetric, GreenPointRule, GreenPointTransaction (`idempotency_key` UNIQUE), Refund, `sub_order.packaging_option_id`, `attempt_count` | ✅ | `backend/prisma/migrations/20261209090000_green_ledger_carbon_packaging_refund` |
| Day 1 | `domain-events.ts` (`order.delivered`, `sub-order.cancelled`), đăng ký GreenCoinsModule | ✅ | `backend/src/common/events/domain-events.ts`, `app.module.ts` |
| Day 1 | Sửa `rollUpOrder` bỏ qua đơn con CANCELLED + test; giới hạn 2 lần giao (UC-12) | ✅ | `sub-order.fsm.ts`, `sub-order.fsm.spec.ts` |
| Day 1 | Báo cáo: xóa BullMQ/Redis, sửa Phạm vi theo Adapter Pattern | 📝 bản nháp → 👥 chép vào Word | `SUA_BAO_CAO_CHUONG_1_3.md` §1–2 |
| Day 2 | GreenPointLedgerService (idempotent, số dư không âm), GreenPointRulesService + test chống cộng trùng | ✅ | `backend/src/modules/green-coins/points/` |
| Day 2 | CarbonCalculator hàm thuần + test (13 ca), PackagingService GET, seed 3 bao bì + hệ số | ✅ | `shipment-carbon/carbon/`, `cart-order/packaging/` |
| Day 3 | Listener `order.delivered` cộng điểm; `GET /me/green-points` | ✅ | `order-points.listener.ts`, `green-points.controller.ts` |
| Day 3 | Báo giá trả CO2e từng đơn con; snapshot CarbonMetric; trừ/hoàn điểm qua sổ cái; phát `order.delivered` | ✅ | `checkout-validation.service.ts`, `checkout.service.ts`, `payments.service.ts`, `shipments.service.ts` |
| Day 4 | Trang Green Coins có lịch sử; Green Score theo tiêu chí ở chi tiết sản phẩm (đã có từ trước) | ✅ | `green-point-history.tsx` |
| Day 4 | `eco-packaging-selector.tsx`, `carbon-footprint-card.tsx` ở checkout và chi tiết đơn | ✅ | `features/cart-order`, `features/shipment-carbon` |
| Day 5 | Hoàn/thu hồi điểm khi `sub-order.cancelled`; backend báo cáo (UC-14) | ✅ | `order-points.listener.ts`, `modules/reports` |
| Day 5 | Khách hủy SubOrder khi PROCESSING; Refund PENDING tự tạo; Admin xác nhận → COMPLETED | ✅ | `sub-orders.service.ts`, `modules/payment-refund/refunds` |
| Day 6 | `admin/reports` (6 chỉ số + biểu đồ + bảng), `admin/users` (UC-13) | ✅ | `features/reports`, `user-table.tsx` |
| Day 6 | `admin/payments` có xác nhận hoàn tiền; `orders/[id]/refund` | ✅ | `refund-management.tsx`, `order-refunds.tsx` |
| Day 7 | `account/addresses` (UC-03) + đổi mật khẩu; seed-demo theo kịch bản 3.2 | ✅ | `address-form.tsx`, `prisma/seed-demo.ts` |
| Day 7 | `promotions` (UC-18); `account/rewards`, `admin/green-coins`, `admin/packaging`, `categories/[id]`, `seller/orders/[id]` không còn 404 | ✅ (làm trang thật cho green-coins, packaging; chuyển hướng cho 3 trang còn lại) | `app/` |
| Day 7 | Chương 4 mục 4.1, 4.2, 4.4 | 📝 | `CHUONG_4_XAY_DUNG_UNG_DUNG.md` |
| Day 8 | ERD từ schema cuối, từ điển dữ liệu, ghi chú bảng gộp/hoãn | 📝 sinh tự động | `ERD_TU_DIEN_DU_LIEU.md` (`node backend/scripts/generate-data-dictionary.mjs`) |
| Day 8 | State Diagram 8 trạng thái; Bảng 3.6, UC-08, UC-12 | 📝 | `SUA_BAO_CAO_CHUONG_1_3.md` §3–4 |
| Day 9 | Mục 4.5 Kiểm thử (coverage, bảng test case, 3 ca E2E) | 📝 | `CHUONG_4_XAY_DUNG_UNG_DUNG.md` §4.5 |
| Day 9 | Mục 4.3 Giao diện: chụp ~15 màn hình | 👥 (danh sách + chú thích sẵn ở §4.3) | |
| Day 10 | Cài lại từ máy sạch theo README (< 20 phút); diễn tập bấm giờ | 👥 | README mục 6 "Chuẩn bị buổi demo" |
| Day 10 | Chương 5 (Kết quả, Hạn chế, Hướng phát triển) | 📝 | `CHUONG_5_KET_LUAN.md` |
| Day 11 | Slide 12–15 trang, video demo dự phòng, cập nhật mục lục/danh mục hình bảng | 👥 | `KICH_BAN_DEMO.md` |
| Day 12 | Tag `v1.0`, xuất PDF, đóng gói | 👥 | |

Thêm ngoài kế hoạch (để code khớp đặc tả báo cáo): đổi mật khẩu (UC-03), `shop.province` cho ước lượng quãng đường,
`GET /carbon/factors` công khai hệ số, xóa 77 tệp khung 0 byte còn lại (126 → 0).

## Definition of Done

| Checkpoint | Tiêu chí | Tình trạng |
|---|---|---|
| 1 (Day 4) | Giỏ 2 shop, giao GREEN + bao bì tái chế, thấy CO2e từng đơn con và tổng, MOCK thành công, 1 MasterOrder + 2 SubOrder + 2 CarbonMetric; DELIVERED → số dư tăng, lịch sử có dòng mới; lặp lại không cộng lần 2 | ✅ kiểm bằng E2E (`checkout-flow.e2e-spec.ts`); 👥 bấm thử trên giao diện |
| 2 (Day 8) | Không thêm tính năng; mọi test pass; không trang 404 trong menu; Chương 3 khớp 8 điểm | ✅ code; 📝 Chương 3 cần chép vào Word |
| 3 (Day 10) | Clone → chạy demo < 20 phút; demo 12–14 phút; Chương 4 hoàn chỉnh, Chương 5 nháp đủ 3 mục | 📝 Chương 4/5 có nháp; 👥 diễn tập, ảnh màn hình |
| 4 (Day 12) | PDF không còn đề mục trống; tag v1.0; video; slide | 👥 |

## Việc nhóm cần làm tiếp

1. Chép các bản nháp vào Word theo `SUA_BAO_CAO_CHUONG_1_3.md` (8 điểm lệch + các điểm lệch phát hiện thêm ở §7).
2. Tra lại hệ số xe máy trong bảng tính DESNZ và tìm nguồn hệ số bao bì (`HE_SO_CARBON.md` mục 2, 4).
3. Reset DB dev + seed demo, chụp màn hình mục 4.3, diễn tập theo `KICH_BAN_DEMO.md`.
4. Review các commit trên nhánh `chore/migrate-e2e-test-db`, push và mở PR vào `main` khi đã đồng ý.
