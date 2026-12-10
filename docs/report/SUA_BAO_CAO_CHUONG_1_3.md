# Danh sách sửa báo cáo Chương 1–3 cho khớp mã nguồn

Đối chiếu `docs/report/DoAn1_OFFCIAL.pdf` (135 trang) với mã nguồn nhánh `chore/migrate-e2e-test-db` sau nước rút
(commit `d1cfc40` → `818fe6f`). Mỗi mục ghi **vị trí** (mục/bảng, số trang in ở chân trang PDF), **hiện tại** (trích
nguyên văn ngắn), **thay bằng** (đoạn văn sẵn để dán vào Word) và **căn cứ mã nguồn**.

Nguyên tắc (bản phản biện 08/12, mục 1.2): sửa báo cáo theo code khi code hợp lý và chạy được; phần cắt bỏ ghi trung
thực ở Chương 5 (`CHUONG_5_KET_LUAN.md`).

## 0. Bảng theo dõi 8 điểm lệch (mục 1.2 của bản phản biện)

| # | Điểm lệch | Phía mã nguồn | Phía báo cáo (mục bên dưới) |
|---|---|---|---|
| 1 | BullMQ/Redis trong thuật ngữ, tài liệu tham khảo | Không dùng (giữ nguyên) | §1 — xóa, chuyển sang Hướng phát triển |
| 2 | "Thanh toán, vận chuyển chỉ ở mức mock" | Adapter: mặc định MOCK/SIMULATION, có VNPAY Sandbox, Ahamove Staging | §2 — sửa 1.3.2, 3.1.1, 2.5.2.3, 2.5.3.3 |
| 3 | Shipment 4 trạng thái, `attempt_count` ≤ 2 | Đã thêm giới hạn 2 lần giao thất bại (`sub-order.fsm.ts:4`, `:22`) | §3 — vẽ lại State Diagram 8 trạng thái, sửa Bảng 3.5, UC-12, UC-17 |
| 4 | Green Coins chỉ để đổi voucher | Đã có cộng điểm khi DELIVERED, sổ cái, quy tắc có phiên bản | §4 — sửa Bảng 3.6, UC-08, dòng UC-08 trong Bảng 3.11 |
| 5 | Eco-Packaging có PackagingOption + OrderPackaging | Đã khôi phục bản tối giản: `packaging_option` + FK trên `sub_order` | §5 — bỏ OrderPackaging, sửa từ điển |
| 6 | 40 bảng | 36 bảng (31 cũ + 5 mới) | §6 — ERD + từ điển sinh từ schema (`ERD_TU_DIEN_DU_LIEU.md`) |
| 7 | Không nhắc tới ORM | Prisma 7 | `CHUONG_4_XAY_DUNG_UNG_DUNG.md` mục 4.1 |
| 8 | Đề mục trống, đánh số tay | — | §9 |

---

## 1. Xóa BullMQ/Redis (điểm #1)

**1a. Danh mục từ viết tắt** (trang 16 của PDF, sau dòng B2C): xóa nguyên dòng
`BullMQ | Bull Message Queue | Thư viện hàng đợi tác vụ bất đồng bộ cho Node.js`.

**1b. Tài liệu tham khảo** (trang 117): xóa [16] Redis Ltd. và [17] Taskforce.sh (BullMQ); đổi số [18] OWASP → [16],
[19] UML → [17]. Thân báo cáo hiện không có trích dẫn dạng [n] nên không phải sửa chỗ khác. Thêm mới (cho Chương 2 và
4):

```
[18] Department for Energy Security and Net Zero (UK), "Greenhouse gas reporting: conversion factors 2024/2025," [Online].
     https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024
[19] VietnamNews, "Study shows coal power dominant as Việt Nam's grid emissions climbed in 2024," [Online].
     https://vietnamnews.vn/environment/1716087/study-shows-coal-power-dominant-as-viet-nam-s-grid-emissions-climbed-in-2024.html
[20] Prisma Data, "Prisma ORM Documentation," [Online]. https://www.prisma.io/docs
```

**1c. Tiêu đề mục Chương 2** (mục lục và thân bài):

| Hiện tại | Thay bằng |
|---|---|
| 2.4. Tầng lưu trữ và dữ liệu đệm (Database & Cache Engine) - MySQL | 2.4. Tầng lưu trữ dữ liệu (Database) – MySQL |
| 2.5. Hạ tầng xử lý bất đồng bộ và tích hợp dịch vụ | 2.5. Đơn hàng đa người bán và tích hợp dịch vụ |

Câu "Các cơ chế Anti-fraud nâng cao, Redis Lua Script, khóa tài khoản tự động và hàng đợi xử lý phạt không thuộc phạm
vi triển khai" ở mục 3.1.1 (trang 26) **giữ nguyên** — câu này đang nói đúng là không làm. BullMQ/Redis được nhắc lại ở
mục 5.3 Hướng phát triển.

## 2. Phạm vi thanh toán và vận chuyển (điểm #2)

**2a. Mục 1.3.2 Phạm vi nghiên cứu** (trang 6), thay đoạn "Đề tài không đặt mục tiêu xây dựng cơ sở dữ liệu chứng nhận
quốc gia… phương thức COD được xử lý trực tiếp trong hệ thống." bằng:

> Đề tài không đặt mục tiêu xây dựng cơ sở dữ liệu chứng nhận quốc gia hoặc tích hợp thanh toán, vận chuyển thực tế
> với toàn bộ ngân hàng, ví điện tử và đơn vị vận chuyển. Thanh toán và vận chuyển được thiết kế theo mẫu **Adapter**:
> mỗi tích hợp là một adapter cài đặt cùng một hợp đồng nghiệp vụ. Chế độ mặc định là **mô phỏng** (thanh toán MOCK và
> COD xử lý trong hệ thống; vận chuyển SIMULATION do Staff đóng vai đơn vị vận chuyển). Bên cạnh đó, nhóm cài đặt hai
> adapter **sandbox thử nghiệm** — VNPAY Sandbox (thanh toán, nhận kết quả có kiểm tra chữ ký qua Return URL và IPN) và Ahamove
> Staging (vận chuyển, nhận cập nhật qua webhook) — để chứng minh kiến trúc mở rộng được. Các adapter sandbox bật bằng
> biến môi trường, không xử lý tiền thật; buổi trình diễn dùng chế độ mô phỏng để không phụ thuộc mạng.

**2b. Mục 3.1.1** (trang 26), câu "Chức năng thanh toán được giới hạn ở COD và/hoặc Payment Gateway mô phỏng
(mock/test). Vận chuyển được mô phỏng trong hệ thống…không yêu cầu tích hợp Webhook thực tế từ GHN/GHTK/GoShip." thay
bằng:

> Thanh toán mặc định ở chế độ mô phỏng (MOCK) và COD; vận chuyển mặc định mô phỏng trong hệ thống: Seller xác nhận
> sẵn sàng giao, Staff/Admin cập nhật các mốc vận chuyển theo máy trạng thái. Hệ thống có adapter sandbox VNPAY và
> Ahamove Staging dùng để thử nghiệm tích hợp, không phải yêu cầu bắt buộc của luồng nghiệp vụ và không xử lý tiền
> thật.

**2c. Mục 2.5.2.3** (trang 23), câu "Đồ án không tích hợp cổng thanh toán production… không triển khai Callback/IPN
hay xác minh chữ ký từ nhà cung cấp thực tế. Khi mở rộng, các cơ chế này có thể được bổ sung thông qua adapter riêng."
thay bằng:

> Đồ án không tích hợp cổng thanh toán production và không xử lý tiền thật. Ngoài adapter mô phỏng, nhóm cài đặt
> adapter VNPAY Sandbox: tạo URL thanh toán có chữ ký HMAC-SHA512, chỉ đổi trạng thái giao dịch khi nhận kết quả
> hợp lệ (đúng chữ ký, đúng mã website, đúng số tiền) từ Return URL hoặc IPN. Hai đường này dùng chung một luồng xử lý
> idempotent dưới khóa giao dịch nên mỗi giao dịch chỉ được ghi nhận một lần; tham số sai chữ ký chỉ được chuyển hướng,
> không làm thay đổi đơn hàng. Nhờ vậy buổi demo trên máy cá nhân không cần mở đường hầm công khai cho IPN.

**2d. Mục 2.5.3.3** (trang 24), câu cuối "Phiên bản đồ án không yêu cầu tạo vận đơn thật, gọi Tracking API hoặc nhận
Webhook từ GHN, GHTK, GoShip hay nhà cung cấp 3PL khác." thay bằng:

> Phiên bản đồ án mặc định mô phỏng vận chuyển; adapter Ahamove Staging (môi trường thử nghiệm) có thể tạo vận đơn thử
> và nhận webhook trạng thái, kèm lối thoát chuyển sang giao mô phỏng khi vận đơn thử nghiệm bị kẹt. Không tích hợp
> GHN, GHTK, GoShip.

Căn cứ: `backend/src/modules/payment-refund/payments/vnpay-sandbox.adapter.ts`,
`backend/src/modules/shipment-carbon/shipments/providers/ahamove-staging.adapter.ts`, cờ `PAYMENT_MOCK_ENABLED`,
`VNPAY_SANDBOX_ENABLED`, `AHAMOVE_STAGING_ENABLED` trong `backend/.env.example`.

## 3. Vận chuyển và trạng thái đơn con (điểm #3)

Mã nguồn không còn bảng Shipment 4 trạng thái: **trạng thái nằm trên đơn con** (`sub_order.status`, 8 giá trị), bảng
`shipment` giữ mã vận đơn và nhà vận chuyển, lịch sử ở `order_status_event`.

**3a. State Diagram mới** — thay hình sơ đồ trạng thái Shipment cũ bằng hai sơ đồ dưới (PlantUML, dán vào
plantuml.com hoặc plugin để xuất hình):

```plantuml
@startuml SubOrderStateMachine
title Máy trạng thái đơn con (SubOrder) — sub-order.fsm.ts
[*] --> AWAITING_PAYMENT : Đặt hàng, thanh toán online
[*] --> PROCESSING : Đặt hàng COD / đơn 0 ₫
AWAITING_PAYMENT --> PROCESSING : Thanh toán SUCCEEDED
AWAITING_PAYMENT --> CANCELLED : Thanh toán FAILED / EXPIRED / CANCELLED\n(hoàn kho, hoàn điểm)
PROCESSING --> READY : Seller xác nhận sẵn sàng\n(tạo vận đơn mô phỏng)
PROCESSING --> CANCELLED : Customer hủy (UC-07)\n(hoàn kho, hoàn điểm, Refund nếu đã trả online)
READY --> IN_TRANSIT : Staff/Admin (mô phỏng)
IN_TRANSIT --> OUT_FOR_DELIVERY
IN_TRANSIT --> DELIVERY_FAILED : attempt_count + 1
OUT_FOR_DELIVERY --> DELIVERED : order.delivered → cộng Green Coins
OUT_FOR_DELIVERY --> DELIVERY_FAILED : attempt_count + 1
DELIVERY_FAILED --> IN_TRANSIT : Giao lại [attempt_count < 2]
DELIVERY_FAILED --> CANCELLED : Hủy, hoàn hàng về shop\n(Staff/Admin, bắt buộc lý do)
DELIVERED --> [*]
CANCELLED --> [*]
@enduml
```

```plantuml
@startuml MasterOrderRollup
title Trạng thái đơn tổng tổng hợp từ đơn con (rollUpOrder) — bỏ qua đơn con CANCELLED
[*] --> AWAITING_PAYMENT
AWAITING_PAYMENT --> PROCESSING : thanh toán thành công
AWAITING_PAYMENT --> CANCELLED : thanh toán thất bại / hết hạn
PROCESSING --> SHIPPING : có đơn con IN_TRANSIT / OUT_FOR_DELIVERY / DELIVERED
SHIPPING --> DELIVERY_ISSUE : có đơn con DELIVERY_FAILED
DELIVERY_ISSUE --> SHIPPING : giao lại
SHIPPING --> COMPLETED : mọi đơn con còn hiệu lực đã DELIVERED
DELIVERY_ISSUE --> COMPLETED : đơn con thất bại bị hủy, phần còn lại đã giao
PROCESSING --> CANCELLED : mọi đơn con bị hủy
@enduml
```

**3b. Bảng 3.5 Quy trình vận chuyển Point-to-Point** (trang 31) — thay toàn bộ 8 bước bằng:

| Bước | Tác nhân | Hoạt động |
|---|---|---|
| 1 | Seller | Xem Sub-order của Shop mình, chuẩn bị hàng theo bao bì Customer đã chọn, xác nhận **READY**. Hệ thống tạo vận đơn mô phỏng (mã `SIM-…`, giao xanh `SIM-GREEN-…`). |
| 2 | Staff/Admin | Đóng vai đơn vị vận chuyển, cập nhật READY → IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED hoặc DELIVERY_FAILED. Cập nhật ngoại lệ (MANUAL) bắt buộc ghi lý do. |
| 3 | System | Kiểm tra bước chuyển theo bảng `shipmentTransitions`; kiểm tra đơn online đã thanh toán SUCCEEDED; khóa dòng đơn tổng để các đơn con cập nhật tuần tự; ghi `order_status_event` (trạng thái, nguồn SELLER/SIMULATION/MANUAL/AHAMOVE/CUSTOMER, người thao tác, ghi chú, thời điểm). |
| 4 | System | Khi DELIVERY_FAILED: tăng `attempt_count`. Nếu `attempt_count` < 2 cho phép giao lại (IN_TRANSIT); khi đã thất bại 2 lần chỉ còn **hủy và hoàn hàng về shop**. |
| 5 | Staff/Admin | Hủy Sub-order sau giao thất bại (bắt buộc lý do): hoàn kho; COD giảm số tiền phải thu; đơn đã trả online sinh **Refund PENDING** (UC-19); hoàn phần Green Coins đã dùng. |
| 6 | System | Khi DELIVERED: phát sự kiện `order.delivered` trong cùng transaction → cộng Green Coins cho đơn con (UC-08). |
| 7 | System | Tổng hợp trạng thái Master Order (bỏ qua Sub-order đã hủy). Với COD: khi mọi Sub-order còn hiệu lực đã giao, giao dịch chuyển **PENDING_MANUAL_RECONCILIATION**, Admin đối soát tiền thu hộ rồi ghi SUCCEEDED. |
| 8 | System (tùy chọn) | Nếu bật Ahamove Staging: webhook cập nhật mốc giao; vận đơn kẹt > 1 giờ hoặc giao thất bại được Staff/Admin chuyển sang giao mô phỏng. |

Bỏ các ý: "Payment.status = PAID", "phát hành Invoice" (không triển khai — hóa đơn chuyển sang Hướng phát triển).

**3c. Đặc tả UC-12** (Bảng 3.23, trang 47) — thay các ô:

- *Mô tả*: Seller xác nhận Sub-order của Shop sẵn sàng giao; Staff/Admin cập nhật các mốc vận chuyển mô phỏng. Khi giao
  thất bại, người thao tác chọn giao lại (tối đa 2 lần thất bại) hoặc hủy và hoàn hàng về shop kèm lý do.
- *Tác nhân*: Seller (READY), Staff/Admin (các mốc vận chuyển, ngoại lệ, hủy sau giao thất bại).
- *ĐK sau cùng*: Sub-order chuyển trạng thái hợp lệ theo máy trạng thái, lịch sử lưu ở `order_status_event`; DELIVERY_FAILED
  tăng `attempt_count`; hủy sau giao thất bại hoàn kho, hoàn điểm và sinh Refund PENDING nếu đã trả online; DELIVERED
  cộng Green Coins; Master Order được tổng hợp lại; COD giao đủ chuyển chờ đối soát.
- *Ngoại lệ*: không đúng Shop/không đủ quyền (403); bước chuyển không hợp lệ hoặc đã hết lượt giao lại (400); trạng
  thái đã đổi bởi người khác (409); thiếu lý do khi cập nhật ngoại lệ hoặc hủy (400); đơn online chưa thanh toán (409).

**3d. Đặc tả UC-17** (Bảng 3.28, trang 49–50): thay "PENDING → SHIPPED → DELIVERED hoặc SHIPPED → FAILED" bằng "READY →
IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED hoặc DELIVERY_FAILED"; bỏ "Payment chuyển PAID, Invoice được phát hành"; câu
"Không tích hợp API/Webhook đơn vị vận chuyển thật" thay bằng "Mặc định mô phỏng; adapter Ahamove Staging (thử nghiệm)
nhận webhook khi được bật". Đổi tiêu đề bảng "Use case Shipment và Webhook 3PL" thành "Use case Vận chuyển (mô phỏng)".

Căn cứ: `backend/src/modules/cart-order/sub-orders/sub-order.fsm.ts:4-48`,
`backend/src/modules/shipment-carbon/shipments/shipments.service.ts:91` (nguồn mốc), `:193` (giới hạn giao lại),
`:199` (hủy sau giao thất bại), `:233` (phát `order.delivered`), `backend/src/modules/cart-order/orders/order-rollup.service.ts:12`.

## 4. Green Coins (điểm #4)

Mô hình chạy thật: **trừ điểm trực tiếp khi thanh toán** (1 điểm = 100 ₫) và **cộng điểm khi đơn con giao thành công**,
mọi thay đổi số dư đi qua sổ cái `green_point_transaction` có khóa chống trùng. Đổi điểm lấy voucher
(PromotionRedemption) **không triển khai** → Hướng phát triển.

**4a. Bảng 3.6 Quy trình tích điểm thưởng xanh** (trang 32) — thay toàn bộ:

| Bước | Tác nhân | Hoạt động |
|---|---|---|
| 1 | Customer | Ở Checkout chọn dùng Green Coins: tối đa min(số dư, (tiền hàng − voucher)/100) điểm; 1 điểm = 100 ₫. |
| 2 | System | Trừ điểm trong cùng transaction tạo đơn, bút toán SPEND khóa `spend:{masterOrderId}`; số dư không được âm. Thanh toán online thất bại/hết hạn → hoàn toàn bộ (REFUND, `spend-refund:{masterOrderId}`). |
| 3 | System | Khi Sub-order chuyển DELIVERED, sự kiện `order.delivered` tính điểm theo **GreenPointRule** đang áp dụng: ⌊tiền hàng thực trả / 10.000 ₫⌋, ×1,5 nếu giao xanh (làm tròn xuống), +5 nếu chọn bao bì xanh; ghi EARN khóa `earn:{subOrderId}` cùng transaction với trạng thái DELIVERED. |
| 4 | System | Sub-order bị hủy → hoàn phần điểm đã dùng của đơn con đó (REFUND, `refund:{subOrderId}`); nếu đơn con từng được cộng điểm thì thu hồi (REVOKE, không để số dư âm). |
| 5 | Customer | Xem số dư, cách nhận điểm và lịch sử bút toán (loại, số điểm, số dư sau giao dịch, đơn liên quan). |
| 6 | Admin | Công bố phiên bản quy tắc mới: phiên bản cũ đóng lại (không sửa), bút toán EARN trỏ tới đúng phiên bản đã dùng. |

**4b. Đặc tả UC-08** (Bảng 3.19, trang 43–44):

- *Mô tả*: Hệ thống ghi nhận cộng/trừ Green Coins qua sổ cái idempotent: trừ khi Customer dùng điểm thanh toán, cộng khi
  đơn con giao thành công theo quy tắc có phiên bản, hoàn/thu hồi khi hủy. Customer xem số dư và lịch sử; Admin công bố
  quy tắc tích điểm. Không đổi quà vật lý, không đổi voucher trong phiên bản này.
- *Tác nhân*: Customer, Admin, System.
- *Kích hoạt*: Customer mở trang Green Coins hoặc dùng điểm khi thanh toán; đơn con chuyển DELIVERED/CANCELLED; Admin công
  bố quy tắc mới.
- *ĐK sau cùng*: Mỗi thay đổi số dư có đúng một bút toán (`green_point_transaction`, `balance_after`, khóa
  `idempotency_key` duy nhất); số dư không âm; lặp lại thao tác hoặc webhook không cộng lần hai.
- *Ngoại lệ*: số dư không đủ (409); khóa đã ghi nhận (bỏ qua, không lỗi); quy tắc không hợp lệ (400).

**4c. Bảng 3.11, dòng UC-08** (trang 38): "Customer xem số dư/lịch sử và đổi Green Coins lấy voucher do Admin cấu hình;
không đổi quà vật lý." → "Customer dùng Green Coins khi thanh toán, nhận điểm khi đơn giao thành công, xem số dư và lịch
sử; Admin công bố quy tắc tích điểm."

**4d. Bảng 3.4 Quy trình đặt hàng và Split đơn** (trang 30–31): bước 3 bỏ "còn lượt sử dụng và thỏa ít nhất một điều kiện
xanh; kiểm tra points_cost nếu voucher đổi bằng Green Coins" (voucher hiện kiểm tra: đang bật, trong thời hạn, tiền hàng
tối thiểu, tối đa 1 mã/đơn); bước 6 thêm "và snapshot CO2e (CarbonMetric)"; bước 10 thay bằng nội dung UC-07 mới (mục 7a).

Căn cứ: `backend/src/modules/green-coins/points/green-point-ledger.service.ts:54-108`,
`green-point-rules.service.ts:54` (công thức), `:83` (chia điểm theo đơn con), `:130` (phiên bản),
`order-points.listener.ts:30`, `:66`, `backend/src/modules/cart-order/checkout/checkout.service.ts:218`,
`backend/src/modules/payment-refund/payments/payments.service.ts:480`.

## 5. Eco-Packaging (điểm #5)

- Từ điển dữ liệu: **xóa** mục 3.4.3.20 Bảng OrderPackaging; **viết lại** mục 3.4.3.16 Bảng PackagingOption theo
  `ERD_TU_DIEN_DU_LIEU.md` (cột `code`, `name`, `description`, `emission_g_co2e`, `is_eco`, `is_default`, `is_active`,
  `sort_order`); mục 3.4.3.18 SubOrder thêm `packaging_option_id` (FK, NULL với đơn cũ), `attempt_count`.
- Ghi chú dưới mục 3.4.3.16: "Danh sách bao bì là dữ liệu tham chiếu nạp bằng migration/seed (3 loại: hộp carton mới –
  mặc định, giấy tái chế, túi tái sử dụng); không có màn hình quản lý. Bản phân tích ban đầu dùng bảng trung gian
  OrderPackaging; khi cài đặt, mỗi đơn con chọn đúng một bao bì nên thay bằng khóa ngoại trên SubOrder."

## 6. Mô hình dữ liệu 40 → 36 bảng (điểm #6)

**6a. Mục 3.4.2** (trang 72): "mô tả chi tiết 40 thực thể CSDL… được biểu diễn bằng mã PlantUML dưới đây:" →

> Sơ đồ Thực thể – Liên kết (ERD) mô tả 36 bảng CSDL của Green Shopping, xuất từ schema Prisma chia theo 7 miền nghiệp vụ
> (Hình 3.31). Bảng ánh xạ ngay dưới hình liệt kê các bảng của bản phân tích ban đầu đã được gộp hoặc chuyển sang hướng
> phát triển.

Hình 3.31: dùng các sơ đồ Mermaid trong `ERD_TU_DIEN_DU_LIEU.md` (dán vào mermaid.live để xuất ảnh, mỗi miền một hình
hoặc ghép).

**6b. Bảng ánh xạ** (đặt dưới Hình 3.31):

| Bảng trong bản phân tích | Trạng thái trong mã nguồn | Ghi chú |
|---|---|---|
| OrderStatusHistory, ShipmentStatusHistory | **Gộp** thành `order_status_event` | Một lịch sử cho đơn con, có nguồn mốc (SELLER/SIMULATION/MANUAL/AHAMOVE/CUSTOMER) |
| OrderPackaging | **Gộp** thành cột `sub_order.packaging_option_id` | Mỗi đơn con một bao bì |
| PackagingOption, CarbonMetric, GreenPointRule, GreenPointTransaction, Refund | **Cài đặt** (migration `20261209090000`) | Lõi xanh và hoàn tiền |
| PaymentGateway | **Thay bằng cấu hình** | Cổng là enum `payment.method` (COD/MOCK/VNPAY) + biến môi trường adapter |
| CarbonRuleVersion | **Thay bằng** `carbon_metric.factor_version` | Bộ hệ số có phiên bản trong mã nguồn, snapshot ghi phiên bản đã dùng |
| Invoice, PromotionRedemption | **Hướng phát triển** | Không triển khai trong phiên bản này |
| (mới) RevokedToken | Thêm khi cài đặt | Thu hồi JWT khi đăng xuất (BM-03) |
| (mới) ProductFavorite | Thêm khi cài đặt | Lượt yêu thích sản phẩm |
| (mới) OrderStatusEvent | Thêm khi cài đặt | Thay cho 2 bảng lịch sử ở trên |

**6c. Từ điển dữ liệu (3.4.3)**: thay bằng nội dung `ERD_TU_DIEN_DU_LIEU.md` (sinh lại bằng
`node backend/scripts/generate-data-dictionary.mjs` mỗi khi đổi schema). Xóa các mục 3.4.3.20 OrderPackaging, 3.4.3.22
OrderStatusHistory, 3.4.3.23 PaymentGateway, 3.4.3.24 Invoice, 3.4.3.28 PromotionRedemption, 3.4.3.38 CarbonRuleVersion,
3.4.3.39 ShipmentStatusHistory; viết lại 3.4.3.16, 3.4.3.21 Shipment, 3.4.3.30–3.4.3.33 theo bản sinh tự động; thêm
`revoked_token`, `product_favorite`, `order_status_event`.

**6d. Đoạn "Giải thích các mối quan hệ cốt lõi"** (trang 73–74) — thay 3 gạch đầu dòng sau:

- *Thanh toán & Hoàn tiền*: Payment gắn với MasterOrder; PaymentEvent lưu từng lần đổi trạng thái. Khi một SubOrder đã
  thanh toán online (MOCK/VNPAY SUCCEEDED) bị hủy, hệ thống tự tạo Refund PENDING tham chiếu SubOrder (UNIQUE) và Payment;
  Admin xác nhận đã hoàn (chế độ demo, không gọi API hoàn tiền của cổng) → Refund COMPLETED, ghi AuditLog. Payment giữ
  SUCCEEDED vì hoàn tiền theo từng đơn con; COD bị hủy không sinh Refund mà giảm số tiền phải thu.
- *Vận chuyển & Phát thải Carbon*: trạng thái giao hàng nằm trên SubOrder (8 trạng thái, Hình sơ đồ trạng thái mục 3a);
  Shipment lưu mã vận đơn, nhà vận chuyển (SIMULATION/AHAMOVE_STAGING); OrderStatusEvent lưu lịch sử kèm lý do;
  `attempt_count` ≤ 2. CarbonMetric là snapshot CO2e của từng SubOrder lúc đặt hàng, ghi phiên bản bộ hệ số.
- *Green Coins & Khuyến mãi*: GreenPointAccount (số dư) và GreenPointTransaction (sổ cái, `idempotency_key` UNIQUE,
  `balance_after`) quản lý điểm; GreenPointRule lưu quy tắc tích điểm theo phiên bản. Điểm được dùng trực tiếp khi thanh
  toán (1 điểm = 100 ₫) và cộng khi SubOrder giao thành công. Promotion là voucher giảm giá độc lập (FIXED/PERCENT, tiền
  hàng tối thiểu, thời hạn); đổi điểm lấy voucher là hướng phát triển.

## 7. Các điểm lệch khác phát hiện khi đối chiếu

**7a. UC-07 Theo dõi và hủy** (Bảng 3.18, trang 43; Bảng 3.11 dòng 7; Bảng 3.4 bước 10). Code cho hủy **từng đơn con**
khi đơn con còn PROCESSING (người bán chưa xác nhận sẵn sàng), không hủy cả đơn tổng một lúc:

- *Mô tả*: Customer xem trạng thái đơn tổng, từng đơn con, lịch sử, CO2e và Green Coins; có thể hủy từng Sub-order khi
  Sub-order còn PROCESSING.
- *ĐK sau cùng*: Sub-order CANCELLED (nguồn CUSTOMER, lưu lý do); tồn kho được hoàn; phần Green Coins đã dùng của đơn con
  được hoàn; đã thanh toán online → Refund PENDING (UC-19); COD → giảm số tiền phải thu; Master Order được tổng hợp lại
  (hủy hết đơn con → CANCELLED).
- *Ngoại lệ*: đơn không thuộc Customer (404); Sub-order đã READY trở đi hoặc đã hủy (409); thiếu lý do (400).
- Bỏ ý "hoàn lượt voucher" (voucher không giới hạn lượt).

Căn cứ: `backend/src/modules/cart-order/sub-orders/sub-orders.service.ts:34`, `:126`; API
`POST /orders/:id/sub-orders/:subOrderId/cancel`.

**7b. UC-03 Quản lý tài khoản cá nhân** (Bảng 3.14): giữ mô tả (code đã có cập nhật họ tên, đổi mật khẩu
`PATCH /users/me/password`, sổ địa chỉ `/addresses`); thêm vào *Mô tả* "và quản lý sổ địa chỉ nhận hàng (tối đa 10, một
địa chỉ mặc định)".

**7c. UC-14 Báo cáo và giám sát** (Bảng 3.25): bổ sung *ĐK sau cùng*: "Báo cáo hiển thị số đơn hợp lệ, doanh thu đã giao,
tổng CO2e ước tính, CO2e tiết kiệm (% so với giao tiêu chuẩn), tỷ lệ đơn con giao xanh và bao bì xanh, Green Coins đã phát
và biểu đồ CO2e theo ngày trong 7/14/30/90 ngày."

**7d. UC-18 Quản lý chương trình ưu đãi xanh** (Bảng 3.29, trang 50–51). Code dùng mô hình voucher tối giản: mã duy nhất,
FIXED/PERCENT (PERCENT có mức giảm tối đa), tiền hàng tối thiểu, thời gian bắt đầu/kết thúc, cờ đang bật; tối đa 1 mã mỗi
đơn; danh sách mã đang hiệu lực công khai ở `/promotions`. Thay *ĐK sau cùng* và *Ngoại lệ*:

- *ĐK sau cùng*: Chương trình được lưu; chỉ mã đang bật và trong thời hạn được áp dụng, khi tiền hàng ≥ mức tối thiểu.
- *Ngoại lệ*: mã trùng (409); thời điểm kết thúc ≤ bắt đầu (400); phần trăm > 100 (400).
- Ghi vào Hạn chế: chưa có trạng thái DRAFT/PAUSED, giới hạn lượt dùng, điều kiện xanh và nhật ký thay đổi cho voucher.

**7e. UC-19 Giám sát thanh toán và hoàn tiền** (Bảng 3.30, trang 51–52). *ĐK sau cùng*: thay "Payment REFUNDED" bằng
"Payment giữ SUCCEEDED (hoàn theo từng đơn con), Refund chuyển COMPLETED kèm người xử lý, thời điểm, ghi chú; ghi
AuditLog REFUND_COMPLETED"; bỏ "thu hồi Green Coins" ở bước xác nhận (việc hoàn/thu hồi điểm xảy ra ngay khi hủy đơn
con). *Ngoại lệ*: "Refund đã COMPLETED → trả nguyên trạng (idempotent)". Căn cứ:
`backend/src/modules/payment-refund/refunds/refunds.service.ts:36`.

**7f. Trạng thái thanh toán**: mọi chỗ ghi "Payment PAID" đổi thành "SUCCEEDED"; COD sau khi giao đủ là
"PENDING_MANUAL_RECONCILIATION" (chờ Admin đối soát) rồi "SUCCEEDED".

## 8. UC-16 và UC-17 là xử lý nội bộ

- Sơ đồ Use Case tổng quát (Hình mục 3.3.3) và nhóm "mua sắm và đặt hàng": vẽ UC-16 nối UC-06 và UC-12 bằng
  `«include»`; UC-17 nối UC-12 bằng `«include»`; không nối trực tiếp với tác nhân. Giữ nguyên số hiệu.
- Bảng 3.11: cột Ý nghĩa của UC-16 thêm "(«include» của UC-06, UC-12)", UC-17 thêm "(«include» của UC-12)".

## 9. Hình thức (điểm #8)

- Mục 3.4.3: xóa danh sách đánh số rỗng ngay trước "3.4.3.1. Bảng User"; mục 3.4 dùng đánh số tự động (Multilevel list)
  như các mục khác thay cho đánh số tay; số bảng 3.4.3.x đánh lại sau khi xóa/thêm bảng ở §6c.
- Chương 4 và Chương 5 đang là đề mục mẫu "Chủ đề cấp độ 2/3/4": thay bằng `CHUONG_4_XAY_DUNG_UNG_DUNG.md` và
  `CHUONG_5_KET_LUAN.md`.
- Sau khi sửa: cập nhật Mục lục, Danh mục hình, Danh mục bảng (References → Update Table), kiểm tra không còn đề mục trống.
