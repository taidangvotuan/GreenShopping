# Danh sách sửa báo cáo Chương 1–3 cho khớp mã nguồn

Bản đối chiếu ngày 14/12/2026 trên nhánh `voyager`, bổ sung cho tài liệu `DoAn1_OFFCIAL_2_capnhat.docx`.
Cập nhật ngày 26/12/2026: UC-01 có bước xác thực email (mục 7g, Hình 3.5 và 3.8), mô hình dữ liệu 41 bảng (mục 6, Hình 3.31).
Các số trang cũ chỉ áp dụng cho bản PDF ban đầu. Khi cập nhật bản Word, tra theo tên mục và số bảng.
Các đặc tả đã cập nhật nằm ở mục 3c (UC-12) và mục 7 (UC-01, UC-07, UC-13, UC-18, UC-21).
Quy trình đặt hàng ở Bảng 3.4 được cập nhật tại mục 4d.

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
| 6 | 40 bảng trong phân tích ban đầu | 41 bảng từ 7 miền dữ liệu, 27 migration | §6 — ERD và từ điển theo schema (`ERD_TU_DIEN_DU_LIEU.md`) |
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

> Thanh toán mặc định hỗ trợ MOCK và COD. Trong quy trình giao hàng mô phỏng, Seller xác nhận sẵn sàng giao hoặc
> hủy đơn con đang xử lý kèm lý do. Staff/Admin cập nhật các mốc tiếp theo. Hệ thống có adapter sandbox VNPAY và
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
PROCESSING --> CANCELLED : Customer hủy một hoặc mọi đơn con đủ điều kiện (UC-07)\nSeller hủy đơn con của shop (UC-12)\nBắt buộc lý do, hoàn kho và điểm, điều chỉnh COD hoặc tạo Refund
READY --> IN_TRANSIT : Staff/Admin (mô phỏng)
IN_TRANSIT --> OUT_FOR_DELIVERY
IN_TRANSIT --> DELIVERY_FAILED : attempt_count + 1
OUT_FOR_DELIVERY --> DELIVERED : order.delivered → tính Green Coins\nvà xác nhận lời mời còn chờ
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
PROCESSING --> CANCELLED : mọi đơn con bị hủy, hoàn lượt voucher
DELIVERY_ISSUE --> CANCELLED : hủy đơn con còn hiệu lực cuối cùng, hoàn lượt voucher
@enduml
```

**3b. Bảng 3.5 Quy trình vận chuyển Point-to-Point** (trang 31) — thay toàn bộ 8 bước bằng:

| Bước | Tác nhân | Hoạt động |
|---|---|---|
| 1 | Seller | Khi đơn con của shop còn `PROCESSING`, Seller chuẩn bị hàng và xác nhận `READY` để tạo vận đơn. Nếu không thể đáp ứng, Seller chọn hủy, nêu lý do và xác nhận. Hệ thống hoàn kho, điểm và xử lý thanh toán như bước 5. |
| 2 | Staff/Admin | Đóng vai đơn vị vận chuyển, cập nhật READY → IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED hoặc DELIVERY_FAILED. Cập nhật ngoại lệ (MANUAL) bắt buộc ghi lý do. |
| 3 | System | Kiểm tra bước chuyển theo bảng `shipmentTransitions`; kiểm tra đơn online đã thanh toán SUCCEEDED; khóa dòng đơn tổng để các đơn con cập nhật tuần tự; ghi `order_status_event` (trạng thái, nguồn SELLER/SIMULATION/MANUAL/AHAMOVE/CUSTOMER, người thao tác, ghi chú, thời điểm). |
| 4 | System | Khi DELIVERY_FAILED: tăng `attempt_count`. Nếu `attempt_count` < 2 cho phép giao lại (IN_TRANSIT); khi đã thất bại 2 lần chỉ còn **hủy và hoàn hàng về shop**. |
| 5 | Staff/Admin | Hủy đơn con sau khi giao thất bại, bắt buộc ghi lý do. Hệ thống hoàn tồn kho và phần Green Coins đã dùng, giảm số tiền COD phải thu hoặc lập yêu cầu hoàn tiền `PENDING` nếu có khoản đã trả trực tuyến. |
| 6 | System | Khi đơn con chuyển sang `DELIVERED`, sự kiện `order.delivered` kích hoạt tính Green Coins (UC-08) và xác nhận lời mời còn chờ của người mua (UC-18) trong cùng giao dịch. |
| 7 | System | Tổng hợp trạng thái đơn tổng. Nếu mọi đơn con đều bị hủy, hoàn lượt voucher. Khi tất cả đơn con còn hiệu lực đã giao bằng mô phỏng, COD chuyển sang `PENDING_MANUAL_RECONCILIATION` chờ Admin đối soát. Vận đơn Ahamove Staging chỉ dùng để thử nghiệm, không xác nhận đã thu tiền. |
| 8 | System (tùy chọn) | Nếu bật Ahamove Staging: webhook cập nhật mốc giao; vận đơn kẹt > 1 giờ hoặc giao thất bại được Staff/Admin chuyển sang giao mô phỏng. |

Bỏ các ý: "Payment.status = PAID", "phát hành Invoice" (không triển khai — hóa đơn chuyển sang Hướng phát triển).

### 3c. UC-12 – Xử lý đơn con và vận chuyển mô phỏng (Bảng 3.23)

| Trường | Nội dung |
|---|---|
| Mô tả | Seller xác nhận sẵn sàng giao hoặc hủy đơn con đang xử lý của shop. Staff và Admin cập nhật mốc giao hàng, xử lý ngoại lệ và hủy sau khi giao thất bại. |
| Tác nhân | Seller, Staff, Admin. |
| Kích hoạt | Seller mở `/seller/shipments` và chọn thao tác. Staff hoặc Admin mở trang tiến độ giao hàng để cập nhật mốc tiếp theo. |
| Điều kiện tiên quyết | Trạng thái hiện tại phải khớp `expectedStatus`. Đơn trực tuyến đã thanh toán thành công. Seller chỉ được hủy đơn con của shop mình khi còn `PROCESSING`. Staff và Admin chỉ hủy sau `DELIVERY_FAILED`. Khi hủy phải có lý do. |
| Điều kiện sau cùng | Hệ thống lưu lịch sử kèm người thao tác, nguồn và lý do. Khi hủy, hệ thống hoàn kho, hoàn phần điểm đã dùng, giảm tiền COD hoặc tạo `Refund PENDING` cho khoản đã trả trực tuyến. Trạng thái đơn tổng được tính lại. Chỉ khi hủy hết đơn con mới hoàn lượt voucher. Mỗi lần giao thất bại tăng `attempt_count`. Giao thành công kích hoạt tính điểm và xác nhận lời mời còn chờ. |
| Ngoại lệ | Thiếu lý do, sai bước chuyển hoặc giao lại sau hai lần thất bại (400). Thiếu quyền (403). Không tìm thấy đơn con trong phạm vi quản lý (404). Trạng thái thay đổi trong lúc thao tác hoặc thanh toán chưa sẵn sàng (409). |
| FR liên quan | FR-14, FR-15, FR-20. |

API `PATCH /api/shipments/:subOrderId/status` nhận `expectedStatus`, `status` và `note`.
Khi Seller hủy đơn con, hệ thống ghi nhận nguồn `SELLER`. Khi Staff hoặc Admin hủy sau giao thất bại, nguồn là `MANUAL`.

**3d. Đặc tả UC-17** (Bảng 3.28, trang 49–50): thay "PENDING → SHIPPED → DELIVERED hoặc SHIPPED → FAILED" bằng "READY →
IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED hoặc DELIVERY_FAILED"; bỏ "Payment chuyển PAID, Invoice được phát hành"; câu
"Không tích hợp API/Webhook đơn vị vận chuyển thật" thay bằng "Mặc định mô phỏng; adapter Ahamove Staging (thử nghiệm)
nhận webhook khi được bật". Đổi tiêu đề bảng "Use case Shipment và Webhook 3PL" thành "Use case Vận chuyển (mô phỏng)".

Mã đối chiếu gồm `cart-order/sub-orders/sub-order.fsm.ts`, `shipment-carbon/shipments/shipments.service.ts`,
`cart-order/sub-orders/sub-orders.service.ts` và `cart-order/orders/order-rollup.service.ts` trong `backend/src/modules/`.

## 4. Green Coins (điểm #4)

Mô hình chạy thật: **trừ điểm trực tiếp khi thanh toán** (1 điểm = 100 ₫) và **cộng điểm khi đơn con giao thành công**,
mọi thay đổi số dư đi qua sổ cái `green_point_transaction` có khóa chống trùng. Bảng `promotion_redemption`
ghi lượt áp dụng voucher cho đơn tổng. Chức năng đổi điểm lấy voucher thuộc hướng phát triển.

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

### 4d. Bảng 3.4 – Quy trình đặt hàng và tách đơn

Ở Bảng 3.3 bước 7, khi khách chọn voucher, hệ thống báo giá dựa trên tài khoản và các sản phẩm được chọn.
Mỗi đơn nhận tối đa một mã. Hệ thống giải thích điều kiện chưa đạt và hiển thị số tiền còn thiếu nếu có.

| Bước | Tác nhân | Nội dung cập nhật của Bảng 3.4 |
|---|---|---|
| 3 | System | Khóa dòng tài khoản và tính lại báo giá cho các dòng đã chọn hoặc sản phẩm Mua ngay. Nếu có voucher, kiểm tra mã đang bật, thời hạn, tiền hàng tối thiểu trước phí giao, đối tượng, số lượt còn lại và ngưỡng Green Score nếu có. Kiểm tra số điểm dùng. Nếu mã hoặc điểm không hợp lệ, từ chối và nêu lý do (400). Nếu tổng tiền khác `expectedTotal`, yêu cầu khách kiểm tra lại (409). |
| 6 | System | Tạo đơn tổng, thanh toán và các đơn con kèm thông tin sản phẩm, bao bì, CO2e và lịch sử ban đầu. Ghi lượt `APPLIED` nếu có voucher và bút toán `SPEND` nếu dùng điểm trong cùng giao dịch. |
| 8 | Customer, System | Thanh toán trực tuyến thành công đưa đơn sang `PROCESSING`. Khi thanh toán thất bại, bị hủy hoặc hết hạn, hệ thống hủy đơn, hoàn tồn kho, hoàn điểm và chuyển lượt voucher sang `RELEASED`. |
| 10 | Customer, System | Khách nêu lý do khi hủy một đơn con còn `PROCESSING` hoặc hủy toàn bộ nếu mọi đơn con đều còn `PROCESSING`. Hệ thống xử lý từng khoản hoàn theo UC-07. Hủy một phần vẫn giữ lượt voucher. |

Bước 3 xét khách mới theo số đơn tổng chưa bị hủy, kể cả đơn còn chờ thanh toán. Với mã dành cho người mời,
chỉ tính những lời mời `QUALIFIED`. Nếu có ngưỡng Green Score, ít nhất một sản phẩm đã chọn phải có điểm
công khai đạt ngưỡng. Hệ thống kiểm tra lại điều kiện này sau khi giữ kho để tránh áp dụng điểm đã mất hiệu lực.

Mã đối chiếu trong `backend/src/modules/` gồm `green-coins/points/order-points.listener.ts`,
`cart-order/checkout/checkout-validation.service.ts`, `cart-order/checkout/checkout.service.ts`,
`promotion/promotions/promotions.service.ts`, `promotion/promotions/release-redemption.ts`
và `payment-refund/payments/payments.service.ts`.

## 5. Eco-Packaging (điểm #5)

Bảng `packaging_option` lưu danh mục bao bì nạp sẵn gồm hộp carton mới, hộp giấy tái chế và túi tái sử dụng.
Mỗi đơn con tham chiếu lựa chọn bao bì qua `sub_order.packaging_option_id`. Cột này cho phép giá trị `NULL`
để đọc các đơn cũ. Admin có thể xem danh mục và hệ số CO2e tại `/admin/packaging`.

## 6. Mô hình dữ liệu 41 bảng (điểm #6)

**6a. Mục 3.4.2 – Sơ đồ thực thể và liên kết**

> Sơ đồ thực thể – liên kết (ERD) mô tả 41 bảng thuộc 7 miền dữ liệu của Green Shopping. So với phiên bản 36 bảng,
> năm bảng bổ sung quản lý tệp ảnh sản phẩm, quan hệ mời bạn, lượt dùng voucher, mốc đã xem thông báo và đăng ký chờ
> xác thực email. Schema Prisma và 27 migration
> xác định kiểu dữ liệu, ràng buộc và quan hệ giữa các bảng.

Đối chiếu Hình 3.31 với các quan hệ và khóa ngoại trong [ERD và từ điển dữ liệu](ERD_TU_DIEN_DU_LIEU.md).

**6b. Bảng ánh xạ** (đặt dưới Hình 3.31):

| Bảng trong bản phân tích | Trạng thái trong mã nguồn | Ghi chú |
|---|---|---|
| OrderStatusHistory, ShipmentStatusHistory | **Gộp** thành `order_status_event` | Một lịch sử cho đơn con, có nguồn mốc (SELLER/SIMULATION/MANUAL/AHAMOVE/CUSTOMER) |
| OrderPackaging | **Gộp** thành cột `sub_order.packaging_option_id` | Mỗi đơn con một bao bì |
| PackagingOption, CarbonMetric, GreenPointRule, GreenPointTransaction, Refund | **Cài đặt** (migration `20261209090000`) | Lõi xanh và hoàn tiền |
| PaymentGateway | **Thay bằng cấu hình** | Cổng là enum `payment.method` (COD/MOCK/VNPAY) + biến môi trường adapter |
| CarbonRuleVersion | **Thay bằng** `carbon_metric.factor_version` | Bộ hệ số có phiên bản trong mã nguồn, snapshot ghi phiên bản đã dùng |
| Invoice | Hướng phát triển | Chưa phát hành hóa đơn |
| ProductImageFile | `product_image_file` | Lưu ảnh tải lên, định dạng, kích thước và người tải. Bảng `product_image` lưu URL ảnh. |
| Referral | `referral` | Mỗi người được mời gắn với tối đa một người mời. Ghi thời điểm đủ điều kiện khi giao thành công lần đầu. |
| PromotionRedemption | `promotion_redemption` | Mỗi đơn tổng có tối đa một lượt dùng voucher, được tính theo tài khoản và mã ưu đãi. |
| (mới) RevokedToken | Thêm khi cài đặt | Thu hồi JWT khi đăng xuất (BM-03) |
| (mới) ProductFavorite | Thêm khi cài đặt | Lượt yêu thích sản phẩm |
| (mới) OrderStatusEvent | Thêm khi cài đặt | Thay cho 2 bảng lịch sử ở trên |
| (mới) NotificationState | Thêm khi cài đặt | Mốc đã xem chuông thông báo của mỗi tài khoản |
| (mới) PendingRegistration | Thêm khi cài đặt | Thông tin đăng ký chờ xác thực email, xóa khi tạo tài khoản hoặc sau 1 giờ |

**6c. Từ điển dữ liệu (3.4.3)**

Đối chiếu 41 bảng với `ERD_TU_DIEN_DU_LIEU.md`, sinh lại bằng `node backend/scripts/generate-data-dictionary.mjs`.
Mỗi tài khoản có mã mời duy nhất gồm 12 ký tự thập lục phân trong `user.referral_code`. Migration sinh mã
cho cả tài khoản cũ và khôi phục lượt đã dùng của các đơn có mã voucher còn đối chiếu được.
Bảng `promotion` có `eligibility`, `min_referrals`, `per_user_limit` và `min_green_score`. Mã cũ có ngưỡng điểm
`NULL` nên không yêu cầu điểm xanh. Ngưỡng 0 vẫn yêu cầu có điểm công khai.
Mỗi lời mời có `invitee_id` duy nhất. Mỗi lượt dùng có `master_order_id` duy nhất và liên kết tới người mua,
voucher và đơn tổng. Tệp ảnh liên kết tới người tải qua `uploaded_by`.

**6d. Giải thích các mối quan hệ cốt lõi**

- Mỗi đơn tổng có một giao dịch thanh toán. Khi hủy đơn con có khoản đã trả trực tuyến, hệ thống tạo
  `Refund PENDING` liên kết với đơn con và giao dịch. Admin xác nhận để chuyển yêu cầu sang `COMPLETED` và ghi
  nhật ký kiểm toán. Giao dịch gốc giữ trạng thái `SUCCEEDED`. Với COD, hệ thống giảm số tiền phải thu và hủy
  giao dịch còn chờ khi mọi đơn con đã hủy.
- Đơn con lưu trạng thái giao hàng và số lần giao thất bại. Vận đơn lưu mã theo dõi và nhà vận chuyển.
  Lịch sử trạng thái lưu lý do và người thao tác. `carbon_metric` ghi lượng CO2e của đơn con tại lúc đặt hàng,
  kèm phiên bản bộ hệ số.
- Tài khoản điểm lưu số dư, sổ cái ghi mỗi bút toán với khóa chống trùng và số dư sau giao dịch.
  Khách dùng điểm khi thanh toán (1 điểm = 100 ₫) và nhận điểm khi đơn con giao thành công theo quy tắc
  đang áp dụng. Voucher có thể giới hạn đối tượng, lượt dùng, số bạn mời thành công và Green Score.
  Hệ thống chỉ tính lượt `APPLIED`. Đổi điểm lấy voucher thuộc hướng phát triển.

## 7. Đối chiếu Bảng 3.11 và đặc tả use case

| Mã | Ý nghĩa cập nhật ở Bảng 3.11 |
|---|---|
| UC-01 | Khách đăng ký với mã mời tùy chọn và xác thực email bằng mã 6 số. Mỗi tài khoản có mã mời riêng để chia sẻ. |
| UC-07 | Khách theo dõi đơn và hủy một đơn con đang xử lý hoặc toàn bộ đơn nếu mọi đơn con còn đang xử lý. |
| UC-12 | Seller chuẩn bị hoặc hủy đơn con của shop khi còn đang xử lý. Staff và Admin cập nhật vận chuyển và xử lý giao thất bại. |
| UC-13 | Staff và Admin tra cứu tài khoản. Admin đổi vai trò, khóa và mở khóa. |
| UC-18 | Admin quản lý điều kiện ưu đãi theo tài khoản, số lượt dùng và Green Score. Khách xem và áp dụng mã phù hợp. |
| UC-21 | Staff và Admin tìm kiếm, lọc và xem chi tiết đơn tổng toàn sàn ở chế độ chỉ đọc. |

### 7a. UC-07 – Theo dõi và hủy đơn tổng hoặc đơn con (Bảng 3.18)

| Trường | Nội dung |
|---|---|
| Mô tả | Khách xem đơn tổng, đơn con, lịch sử trạng thái, CO2e và Green Coins. Khách có thể hủy từng đơn con hoặc hủy toàn bộ đơn. |
| Tác nhân | Customer. |
| Kích hoạt | Khách mở chi tiết đơn, chọn “Hủy đơn con” hoặc “Hủy toàn bộ đơn”, nhập lý do rồi xác nhận. |
| Điều kiện tiên quyết | Khách đã đăng nhập và sở hữu đơn. Đơn con cần hủy phải còn `PROCESSING`. Để hủy toàn bộ, mọi đơn con đều phải còn `PROCESSING`. |
| Điều kiện sau cùng | Hệ thống ghi `CANCELLED` và lý do cho từng đơn con bị hủy, hoàn kho và điểm tương ứng, giảm tiền COD hoặc tạo `Refund PENDING` cho từng khoản đã trả trực tuyến. Khi hủy hết, đơn tổng chuyển sang `CANCELLED` và hệ thống hoàn lượt voucher. Hủy một phần vẫn tính lượt. |
| Ngoại lệ | Lý do trống hoặc dài quá 500 ký tự (400). Đơn không tồn tại hoặc không thuộc khách (404). Trạng thái không phù hợp (409), kể cả khi có đơn con đã `READY`. Nếu hủy toàn bộ thất bại, không đơn con nào bị thay đổi bởi yêu cầu này. |
| FR liên quan | FR-09, FR-23. |

Hai API `POST /api/orders/:id/cancel` và `POST /api/orders/:id/sub-orders/:subOrderId/cancel` dùng chung xử lý hủy
trong `backend/src/modules/cart-order/sub-orders/sub-orders.service.ts`.

**7b. UC-03 Quản lý tài khoản cá nhân** (Bảng 3.14): giữ mô tả (code đã có cập nhật họ tên, đổi mật khẩu
`PATCH /users/me/password`, sổ địa chỉ `/addresses`); thêm vào *Mô tả* "và quản lý sổ địa chỉ nhận hàng (tối đa 10, một
địa chỉ mặc định)".

**7c. UC-14 Báo cáo và giám sát** (Bảng 3.25): bổ sung *ĐK sau cùng*: "Báo cáo hiển thị số đơn hợp lệ, doanh thu đã giao,
tổng CO2e ước tính, CO2e tiết kiệm (% so với giao tiêu chuẩn), tỷ lệ đơn con giao xanh và bao bì xanh, Green Coins đã phát
và biểu đồ CO2e theo ngày trong 7/14/30/90 ngày."

### 7d. UC-18 – Quản lý chương trình ưu đãi (Bảng 3.29)

| Trường | Nội dung |
|---|---|
| Mô tả | Admin cấu hình mã giảm theo số tiền hoặc tỷ lệ, thời hạn, tiền hàng tối thiểu, đối tượng, giới hạn lượt và ngưỡng Green Score tùy chọn. Người dùng xem mã đang hiệu lực tại `/promotions`. |
| Tác nhân | Admin quản lý chương trình. Customer xem điều kiện và áp dụng mã khi mua hàng. |
| Kích hoạt | Admin tạo, cập nhật, bật hoặc tắt mã. Khách đăng nhập để xem điều kiện tài khoản và chọn voucher cho đơn. |
| Điều kiện tiên quyết | Admin có quyền quản lý ưu đãi. Mỗi đơn áp dụng tối đa một mã đang bật, còn hiệu lực, đạt tiền hàng tối thiểu và thỏa mọi điều kiện đã cấu hình. |
| Điều kiện sau cùng | Hệ thống lưu mã in hoa duy nhất. Khi tạo đơn, máy chủ khóa dòng người mua, kiểm tra lại báo giá và ghi một lượt `APPLIED` trong cùng giao dịch. Hủy một phần vẫn tính lượt. Hủy toàn bộ, thanh toán trực tuyến thất bại, bị hủy hoặc hết hạn chuyển lượt sang `RELEASED`. |
| Ngoại lệ | Mã trùng (409). Ngày kết thúc không sau ngày bắt đầu, tỷ lệ ngoài 1–100%, số lượt hoặc số bạn yêu cầu dưới 1, ngưỡng điểm ngoài 0–100 hoặc có quá hai chữ số thập phân (400). Báo giá nêu rõ điều kiện chưa đạt, không giảm tiền và chưa trừ lượt. |
| FR liên quan | FR-19. |

Các điều kiện tài khoản do Admin chọn gồm

- `ALL` áp dụng cho mọi tài khoản có lượt còn lại.
- `NEW_CUSTOMER` dành cho người chưa có đơn tổng còn hiệu lực. Đơn chờ thanh toán vẫn tính cho đến khi bị hủy.
- `REFERRER` dành cho người mời có đủ bạn đã nhận hàng thành công. Mỗi bạn có trạng thái `QUALIFIED` chỉ được tính một lần.

Mặc định mỗi tài khoản dùng một lần cho mỗi mã, số bạn tối thiểu với `REFERRER` là một.
Điều kiện Green Score có thể kết hợp với bất kỳ nhóm nào. Khi có ngưỡng, ít nhất một sản phẩm đã chọn phải có
điểm công khai đạt ngưỡng và chứng nhận hiện hành đã duyệt, còn hiệu lực. Để trống ngưỡng là bỏ điều kiện này.
Các mã mẫu `KHACHMOI`, `MOIBAN` và `XANH80` minh họa ba trường hợp.

**7e. UC-19 Giám sát thanh toán và hoàn tiền** (Bảng 3.30, trang 51–52). *ĐK sau cùng*: thay "Payment REFUNDED" bằng
"Payment giữ SUCCEEDED (hoàn theo từng đơn con), Refund chuyển COMPLETED kèm người xử lý, thời điểm, ghi chú; ghi
AuditLog REFUND_COMPLETED"; bỏ "thu hồi Green Coins" ở bước xác nhận (việc hoàn/thu hồi điểm xảy ra ngay khi hủy đơn
con). *Ngoại lệ*: "Refund đã COMPLETED → trả nguyên trạng (idempotent)". Căn cứ:
`backend/src/modules/payment-refund/refunds/refunds.service.ts:36`.

**7f. Trạng thái thanh toán**: mọi chỗ ghi "Payment PAID" đổi thành "SUCCEEDED"; COD sau khi giao đủ là
"PENDING_MANUAL_RECONCILIATION" (chờ Admin đối soát) rồi "SUCCEEDED".

### 7g. UC-01 – Đăng ký tài khoản (Bảng 3.12)

| Trường | Nội dung |
|---|---|
| Mô tả | Khách điền thông tin, có thể nhập mã mời, rồi xác thực email bằng mã 6 số để tạo tài khoản. Sau khi đăng ký, mỗi người có mã mời riêng. |
| Tác nhân | Guest. |
| Kích hoạt | Khách mở trang đăng ký hoặc liên kết `/register?ref=MÃ`. Hệ thống điền sẵn mã từ liên kết và cho phép sửa hoặc bỏ mã. |
| Điều kiện tiên quyết | Thông tin hợp lệ, email và số điện thoại chưa được sử dụng. Nếu nhập mã, người mời phải tồn tại và khác người đăng ký. |
| Luồng chính | (1) Khách gửi thông tin đăng ký. (2) Hệ thống kiểm tra, lưu đăng ký chờ và gửi mã tới email, chưa tạo tài khoản. (3) Khách nhập mã. (4) Mã đúng: hệ thống tạo tài khoản và chuyển tới trang đăng nhập. |
| Luồng thay thế | Khách chọn gửi lại mã sau 60 giây, mã cũ hết hiệu lực. Khách chọn sửa thông tin và gửi lại form, nội dung đã điền được giữ. |
| Điều kiện sau cùng | Trong một giao dịch, hệ thống xóa đăng ký chờ và tạo tài khoản `ACTIVE` với mật khẩu đã băm, vai trò `CUSTOMER`, mã mời duy nhất, địa chỉ mặc định, ví điểm và nhật ký đăng ký. Nếu có mã hợp lệ, hệ thống ghi lời mời `PENDING`. |
| Ngoại lệ | Mã sai, tự mời theo email hoặc số điện thoại, dữ liệu không hợp lệ (400). Email hoặc số điện thoại đã tồn tại (409). Mã xác thực sai, quá 10 phút hoặc đã nhập quá 5 lần (400). Đăng ký chờ quá 1 giờ hoặc đã dùng (410). Gửi lại mã quá sớm hoặc quá 5 email trong 1 giờ (429). Không gửi được email (503). Giao dịch thất bại không để lại lời mời hay tài khoản dở dang. |
| FR liên quan | FR-01. |

Tại `/account/referrals`, người dùng xem mã, liên kết mời và danh sách bạn đã đăng ký.
Khi đơn con đầu tiên của người được mời giao thành công, hệ thống chuyển lời mời sang `QUALIFIED` và lưu
`qualified_at`. Người mời được tính thêm một bạn cho UC-18. Người được mời có thể dùng mã khách mới nếu chưa
có đơn tổng còn hiệu lực.

### 7h. UC-13 – Quản lý tài khoản và quyền (Bảng 3.24)

| Trường | Nội dung |
|---|---|
| Mô tả | Admin và Staff xem danh sách, tìm theo email, họ tên hoặc số điện thoại. Chỉ Admin được đổi vai trò, khóa và mở khóa. |
| Tác nhân | Admin, Staff (chỉ tra cứu). |
| Kích hoạt | Người dùng mở `/admin/users`. Admin chọn tài khoản, chọn thao tác và xác nhận. |
| Điều kiện tiên quyết | Người thao tác đã đăng nhập và có quyền tương ứng. Chỉ cho phép chuyển giữa `ACTIVE` và `LOCKED`, kèm lý do từ 1 đến 500 ký tự sau khi loại khoảng trắng hai đầu. |
| Điều kiện sau cùng | Mỗi thay đổi được ghi cùng giao dịch với nhật ký `ROLE_CHANGE` hoặc `USER_STATUS_CHANGE`. Quyền và trạng thái mới có hiệu lực ở yêu cầu tiếp theo. Tài khoản bị khóa không thể đăng nhập hay sử dụng token đang có. Hệ thống bảo đảm còn ít nhất một Admin hoạt động khi nhiều người thao tác đồng thời. |
| Ngoại lệ | Admin tự khóa hoặc tự đổi vai trò, lý do trống hay vai trò không hợp lệ (400). Không đủ quyền (403). Tài khoản không tồn tại (404). Không hỗ trợ đổi trạng thái từ `INACTIVE` hoặc `PENDING` (409). |
| FR liên quan | FR-17. |

API `PATCH /api/users/:id/status` nhận trạng thái đích và lý do. API `PATCH /api/users/:id/roles` thay vai trò.
Việc sửa ma trận quyền trên giao diện nằm ngoài phạm vi đồ án.

### 7i. UC-21 – Giám sát đơn hàng (Bảng 3.32)

| Trường | Nội dung |
|---|---|
| Mô tả | Staff và Admin tra cứu đơn tổng toàn sàn, xem các đơn con và lịch sử trong chế độ chỉ đọc. |
| Tác nhân | Staff, Admin. |
| Kích hoạt | Người dùng mở `/admin/orders`, tìm theo mã đơn hoặc số điện thoại người nhận, lọc theo tên shop, trạng thái đơn, trạng thái thanh toán và khoảng ngày đặt. Sau đó chọn đơn để xem chi tiết. |
| Điều kiện tiên quyết | Người dùng đã đăng nhập và có quyền tra cứu. Nếu nhập cả hai mốc ngày thì ngày bắt đầu không được sau ngày kết thúc. |
| Điều kiện sau cùng | Danh sách phân trang hiển thị đơn mới nhất trước. Khoảng ngày bao gồm hai đầu mốc theo giờ Việt Nam. Chi tiết hiển thị đơn con, sản phẩm, thanh toán, vận chuyển và lịch sử. Tra cứu không làm thay đổi đơn. Thao tác vận chuyển và hoàn tiền thuộc UC-12, UC-17 và UC-19. |
| Ngoại lệ | Bộ lọc không hợp lệ (400). Chưa đăng nhập (401). Không đủ quyền (403). Không tìm thấy đơn khi xem chi tiết (404). Dữ liệu thanh toán chưa sẵn sàng (409). Nếu bộ lọc không có kết quả, hệ thống trả danh sách rỗng. |
| FR liên quan | FR-22. |

API chỉ đọc gồm `GET /api/orders/manage` và `GET /api/orders/manage/:id` trong
`backend/src/modules/cart-order/orders/orders.controller.ts`.

## 8. Sơ đồ use case

Đánh dấu hoàn thành các chức năng thuộc UC-07, UC-12, UC-13, UC-18 và UC-21. Gắn “Nhập mã mời / mời bạn bè”
với UC-01 và UC-18, gắn “Điều kiện voucher theo tài khoản” với UC-18. Hai chức năng bổ sung này giữ nguyên
tổng số 22 use case, trong đó 20 đã hoàn thành và 2 ở mức tinh gọn (UC-08, UC-19).

- Sơ đồ Use Case tổng quát (Hình mục 3.3.3) và nhóm "mua sắm và đặt hàng": vẽ UC-16 nối UC-06 và UC-12 bằng
  `«include»`; UC-17 nối UC-12 bằng `«include»`; không nối trực tiếp với tác nhân. Giữ nguyên số hiệu.
- Bảng 3.11: cột Ý nghĩa của UC-16 thêm "(«include» của UC-06, UC-12)", UC-17 thêm "(«include» của UC-12)".

## 9. Hình thức (điểm #8)

- Mục 3.4.3: xóa danh sách đánh số rỗng ngay trước "3.4.3.1. Bảng User"; mục 3.4 dùng đánh số tự động (Multilevel list)
  như các mục khác thay cho đánh số tay; số bảng 3.4.3.x đánh lại sau khi xóa/thêm bảng ở §6c.
- Đối chiếu số liệu và bảng tổng hợp mức độ hoàn thành với [Chương 4](CHUONG_4_XAY_DUNG_UNG_DUNG.md)
  và [Chương 5](CHUONG_5_KET_LUAN.md).
- Sau khi sửa: cập nhật Mục lục, Danh mục hình, Danh mục bảng (References → Update Table), kiểm tra không còn đề mục trống.
