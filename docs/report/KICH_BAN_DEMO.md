# Kịch bản demo 13 phút và câu hỏi phản biện

Thông điệp xuyên suốt: **Green Shopping không tin lời người bán mà tin minh chứng, và cho người mua thấy tác động môi
trường của từng lựa chọn.**

## Chuẩn bị (trước buổi bảo vệ)

1. `backend/.env`: `SEED_DEMO=true`, `PAYMENT_MOCK_ENABLED=true`, `VNPAY_SANDBOX_ENABLED=false`,
   `AHAMOVE_STAGING_ENABLED=false` (không phụ thuộc mạng).
2. `npm run db:up` → `npx -w backend prisma migrate reset` → `npx -w backend prisma db seed` → `npm run dev`.
   Seed tạo 3 hồ sơ shop, 36 đơn lịch sử 14 ngày (cho biểu đồ), customer@ 1.240 điểm.
   Tài khoản mẫu đăng nhập ngay, không cần xác thực email. Chỉ khi muốn demo **đăng ký** (UC-01) mới cần gửi email: điền
   `SMTP_*` trong `backend/.env` và thử trước với một hộp thư mở được trên máy demo (cần mạng). Dự phòng khi mất mạng: để
   trống `SMTP_*` rồi khởi động lại backend, mã hiện trong log `[BE]`.
3. Mở sẵn 3 cửa sổ ẩn danh + 1 tab Swagger (`http://localhost:3001/api/docs`):

| Cửa sổ | Tài khoản (mật khẩu trong README mục 6) | Trang mở sẵn |
|---|---|---|
| Customer | `customer@greenshopping.vn` | `/products` |
| Seller | `seller@greenshopping.vn` (Shop A Mộc Living), đổi sang `seller2@` khi cần Shop B | `/seller/certifications` |
| Staff/Admin | `staff@greenshopping.vn`, đổi sang `admin@` cho báo cáo | `/admin/green-moderation` |

4. Video dự phòng quay theo đúng kịch bản (Day 11).

## Kịch bản

| Thời gian | Vai trò | Thao tác | Thông điệp |
|---|---|---|---|
| 0:00–1:00 | Trình bày | Vấn đề greenwashing; 4 luồng sẽ demo | Sàn này khác ở chỗ kiểm chứng và đo tác động |
| 1:00–4:00 | Seller A → Staff | Seller nộp minh chứng PDF cho một tiêu chí (UC-11) → Staff duyệt từng tiêu chí, chấm điểm → Green Score phiên bản mới (UC-09). Mở sản phẩm Shop C "phân hủy sinh học 100%": INCOMPLETE, không công bố điểm. Đăng nhập `seller2@`: cảnh báo chứng nhận còn 3 ngày hết hạn | Điểm xanh đến từ minh chứng đã duyệt, có hạn, có phiên bản |
| 4:00–5:00 | Customer | Lọc theo chứng nhận và Green Score; chi tiết sản phẩm: điểm theo từng tiêu chí, trọng số (UC-04) | Người mua thấy vì sao sản phẩm được điểm đó |
| 5:00–8:00 | Customer | Giỏ 2 shop (Mộc Living + EcoLife). Checkout: chọn "Giao hàng bằng xe máy điện" và "Túi giao hàng tái sử dụng" → thẻ CO2e đổi ngay, "giảm X g CO2e"; điểm dự kiến tăng; dùng 100 điểm; thanh toán MOCK → 1 đơn tổng, 2 đơn con (UC-05, UC-06, UC-16) | Mỗi lựa chọn xanh có con số cụ thể |
| 8:00–10:30 | Seller A, Staff | Seller A xác nhận sẵn sàng giao (READY). Staff mô phỏng IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED → Customer thấy "+N Green Coins" ở đơn và trang Green Coins. Tab Swagger: gửi PROCESSING → DELIVERED → **400** (bước nhảy sai bị chặn). Đơn con Shop B: `seller2@` xác nhận READY; Staff báo **giao thất bại** → "Giao lại (lần 2/2)" → giao thành công (UC-12) | Trạng thái đơn được kiểm soát; điểm chỉ cộng khi giao thật, không cộng trùng |
| 10:30–12:00 | Admin | `/admin/reports` 14 ngày: đơn, doanh thu đã giao, tổng CO2e, CO2e tiết kiệm (%), % giao xanh, điểm đã phát; biểu đồ + bảng (UC-14). Lướt `/admin/packaging` (công thức, hệ số, nguồn) | Nền tảng đo được tác động tổng thể, công thức công khai |
| 12:00–13:00 | Trình bày | Chạy `npm run test:unit` (khoảng 1 phút): 420 ca đạt; nêu thêm 202 ca E2E trên DB test riêng và 65 ca kiểm thử frontend (số đo ngày 26/12/2026, Bảng 4.3) | Kết quả được kiểm chứng bằng kiểm thử tự động |

Lưu ý khác với bản kế hoạch: **việc báo giao thất bại do Staff (đóng vai đơn vị vận chuyển) thực hiện**, Seller chỉ xác
nhận sẵn sàng giao (quyết định ngày 05/12, `shipments.service.ts:91`). Phần hủy đơn con (UC-07) và hoàn tiền (UC-19)
để dành trả lời khi hội đồng hỏi: hủy một đơn con còn PROCESSING ở trang chi tiết đơn → Admin xác nhận ở
`/admin/payments`.

## Câu hỏi phản biện và hướng trả lời (kèm vị trí mã nguồn)

| # | Câu hỏi | Hướng trả lời | Chỉ vào |
|---|---|---|---|
| 1 | Green Score tính thế nào, ai quyết định trọng số? | Trung bình có trọng số trên bộ tiêu chí Admin công bố (UC-20); số học nguyên; đổi bộ tiêu chí → `rule_version` mới, điểm cũ giữ trong lịch sử GreenEvaluation; thiếu tiêu chí bắt buộc → INCOMPLETE | `green-score.ts:107` |
| 2 | Staff chấm thủ công có chủ quan không? | Chỉ chấm trên minh chứng đính kèm theo tiêu chí công khai; mỗi lần duyệt ghi người duyệt + AuditLog; tự động hóa (OCR, API cơ quan cấp) là hướng phát triển | `certification-moderation.service.ts` |
| 3 | Chứng nhận hết hạn thì sao? | Scheduler 30 phút/lần chuyển APPROVED quá hạn → EXPIRED, tạo phiên bản đánh giá mới, ẩn điểm; demo bằng Shop B | `green-expiry.scheduler.ts:32` |
| 4 | Split Order có tạo đơn dở dang không? | MasterOrder, SubOrder, OrderItem, giữ tồn kho, trừ điểm, snapshot CO2e trong một transaction InnoDB; `requestId` + `requestHash` chặn bấm 2 lần | `checkout.service.ts:80` |
| 5 | Thanh toán thất bại sau khi đã tách đơn? | Payment gắn MasterOrder; FAILED/EXPIRED → mọi SubOrder CANCELLED, hoàn kho, hoàn điểm (bút toán `spend-refund:`) cùng transaction | `payments.service.ts:480` |
| 6 | Một đơn con giao xong, một đơn con bị hủy? | `rollUpOrder` bỏ qua đơn con đã hủy → COMPLETED; có unit test và E2E cho đúng kịch bản | `sub-order.fsm.ts:42` |
| 7 | Con số CO2e có chính xác không? | Ước lượng tham khảo, công thức và hệ số công khai (`/admin/packaging`, `GET /api/carbon/factors`), dùng để so sánh tương đối; snapshot lưu phiên bản hệ số | `carbon-factors.ts`, `HE_SO_CARBON.md` |
| 8 | Sao không dùng khoảng cách thật? | Không có API bản đồ trong phạm vi; chia theo vùng giữ đúng thứ tự gần < xa, nhận cả tên tỉnh trước/sau sáp nhập 2025; thay API chỉ cần đổi một hàm | `carbon-calculator.service.ts:59` |
| 9 | Green Coins có bị lạm dụng không? | Chỉ cộng khi giao thành công; khóa `earn:{subOrderId}` UNIQUE; khóa dòng tài khoản; thu hồi khi hủy; số dư không âm (code + CHECK CSDL) | `green-point-ledger.service.ts:54` |
| 10 | Bản phân tích 40 bảng mà code 41 bảng? | Không phải ánh xạ một-một: khi cài đặt gộp bảng trùng vai trò (2 bảng lịch sử → `order_status_event`, OrderPackaging → FK), bỏ bảng ngoài phạm vi (Invoice, PaymentGateway, CarbonRuleVersion) và thêm bảng phát sinh (`revoked_token`, `product_favorite`, `product_image_file`, `notification_state`, `pending_registration`); ERD cuối sinh từ schema | `ERD_TU_DIEN_DU_LIEU.md` |
| 11 | Báo cáo nói mock mà code có VNPAY, Ahamove? | Adapter Pattern: cùng hợp đồng, mặc định MOCK/SIMULATION; adapter sandbox chứng minh mở rộng được, bật bằng biến môi trường, không xử lý tiền thật | `vnpay-sandbox.adapter.ts`, `ahamove-staging.adapter.ts` |
| 12 | Khác gì sàn TMĐT gắn nhãn "xanh"? | Nhãn xanh thường do người bán tự khai; ở đây điểm chỉ công bố khi có minh chứng được duyệt, có phiên bản, có hạn, và người mua thấy CO2e của từng lựa chọn giao hàng, bao bì, được thưởng điểm khi chọn xanh | — |
| 13 | Vì sao điền xong form mà chưa có tài khoản? | Phải nhập mã gửi tới email mới tạo tài khoản, nên không ai giữ chỗ được email hay số điện thoại của người khác; mã 10 phút, 5 lượt nhập, CSDL chỉ lưu HMAC của mã | `auth.service.ts` (`verifyRegistration`), `registration-code.ts` |

Đường dẫn mã nguồn đầy đủ: `backend/src/modules/<module>/...` (ví dụ
`backend/src/modules/cart-order/sub-orders/sub-order.fsm.ts`).
