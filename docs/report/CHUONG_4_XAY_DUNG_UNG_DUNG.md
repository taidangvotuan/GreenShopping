# Chương 4. XÂY DỰNG ỨNG DỤNG

> Bản nháp để chép vào Word (thay các đề mục mẫu "Chủ đề cấp độ 2/3/4"). Số liệu đo ngày 08/12/2026 trên nhánh
> `chore/migrate-e2e-test-db`; chạy lại các lệnh ở mục 4.5 trước khi nộp để cập nhật. Phần cần nhóm tự làm đánh dấu
> **[Nhóm]**.

## 4.1. Môi trường và công cụ phát triển

Bảng 4.1. Công cụ và phiên bản sử dụng

| Nhóm | Công cụ (phiên bản) | Vai trò trong đồ án |
|---|---|---|
| Ngôn ngữ, runtime | TypeScript 6.0 (backend), 5.9 (frontend); Node.js 24 | Một ngôn ngữ có kiểu tĩnh cho cả hai phía |
| Frontend | Next.js 16.4 (App Router), React 19.3, Tailwind CSS 4.3 | Giao diện Storefront, kênh Người bán, khu Quản trị; middleware phân quyền theo vai trò |
| Truy vấn dữ liệu FE | TanStack Query 5, Axios, Zod 4, React Hook Form | Bộ nhớ đệm phía client, kiểm tra biểu mẫu |
| Biểu đồ | Recharts 3 | Biểu đồ CO2e theo ngày ở trang Báo cáo |
| Backend | NestJS 12 (modular monolith), class-validator, Passport JWT, @nestjs/event-emitter, @nestjs/schedule, Swagger | REST API `/api`, kiểm tra dữ liệu vào, xác thực, sự kiện miền, tác vụ định kỳ, tài liệu API `/api/docs` |
| ORM | **Prisma ORM 7.10** (schema chia 7 tệp theo miền, adapter MariaDB) | Ánh xạ 36 bảng, migration có phiên bản, truy vấn có kiểu, transaction |
| CSDL | MySQL 8.4 (InnoDB) | Lưu trữ quan hệ, khóa ngoại, CHECK constraint, transaction ACID |
| Hạ tầng dev | Docker Compose | MySQL dev (cổng 3307) và MySQL test riêng (cổng 3308) |
| Kiểm thử | Jest 30 + ts-jest, Supertest 7 | Unit test hàm/service, E2E gọi HTTP thật trên DB test |
| Chất lượng mã | oxlint (type-aware), Prettier | Lint và định dạng |
| Quản lý mã nguồn | Git, GitHub (Pull Request) | Làm việc theo nhánh, review chéo |

## 4.2. Kiến trúc triển khai

Hình 4.1. Sơ đồ thành phần triển khai (vẽ lại bằng draw.io hoặc dán Mermaid vào mermaid.live)

```mermaid
flowchart LR
  B[Trình duyệt] -->|HTTPS| FE["Next.js 16 – App Router\n(Storefront · Seller · Admin)"]
  FE -->|REST JSON + JWT| API["NestJS 12 – REST API /api"]
  subgraph API_MODULES[Module nghiệp vụ]
    AU[auth-user] --- SP[shop-product] --- CO[cart-order] --- PR[payment-refund]
    SC[shipment-carbon] --- GC[green-coins] --- PM[promotion] --- RP[reports]
  end
  API --> API_MODULES
  API_MODULES -->|Prisma ORM 7| DB[(MySQL 8.4 InnoDB\n36 bảng)]
  CO -. "sự kiện miền order.delivered / sub-order.cancelled\n(trong cùng transaction)" .-> GC
  PR --> PAY{{"Payment Adapter\nMOCK · COD · VNPAY Sandbox"}}
  SC --> LOG{{"Logistics Adapter\nSIMULATION · Ahamove Staging"}}
  API --> CRON["Tác vụ định kỳ\nhết hạn hồ sơ xanh · hết hạn thanh toán"]
```

Hệ thống là **modular monolith**: một tiến trình NestJS, mỗi miền nghiệp vụ là một module có controller/service riêng,
dùng chung một CSDL MySQL nên mọi nghiệp vụ nhiều bước (tách đơn, trừ tồn kho, trừ điểm) nằm trong **một transaction
InnoDB** — không cần saga hay hàng đợi. Các module giao tiếp lỏng qua **sự kiện miền** (`common/events/domain-events.ts`):
bên phát gọi `emitAsync` ngay trong transaction và truyền `tx`, bên nghe ghi bằng chính `tx` đó, nên trạng thái đơn và
bút toán điểm cùng commit hoặc cùng rollback. Thanh toán và vận chuyển theo **mẫu Adapter**: mặc định mô phỏng, adapter
sandbox bật bằng biến môi trường.

Bảng 4.2. Module nghiệp vụ

| Module | Use Case | Thành viên | API |
|---|---|---|---|
| auth-user | UC-01, UC-02, UC-03, UC-13 | Tuấn Tài | 14 |
| shop-product | UC-04, UC-09, UC-10, UC-11, UC-15, UC-20, UC-22 | Tuấn Tài | 55 |
| cart-order | UC-05, UC-06, UC-07, UC-16 | Thái Bình | 11 |
| payment-refund | UC-06 (thanh toán), UC-19 | Thái Bình | 8 |
| shipment-carbon | UC-12, UC-17, Carbon Footprint | Thái Bình | 6 |
| green-coins | UC-08 | Tuấn Tài | 5 |
| promotion | UC-18 | Thái Bình | 4 |
| reports | UC-14, UC-21 | Tuấn Tài | 1 |
| *Tổng* |  |  | **105** endpoint (+1 health) |

Phân quyền: JWT (HS256, hạn 30 phút, thu hồi khi đăng xuất qua bảng `revoked_token`) + RBAC 4 vai trò CUSTOMER, SELLER,
STAFF, ADMIN; guard toàn cục theo thứ tự Throttler → JWT → Roles; frontend chặn route bằng cùng bảng quy tắc
(`shared/lib/route-permissions.ts`).

## 4.3. Giao diện chương trình

**[Nhóm]** Chụp màn hình theo thứ tự kịch bản demo (`KICH_BAN_DEMO.md`), sau khi chạy seed demo. Mỗi hình kèm 2–3 câu
mô tả và mã UC. Gợi ý danh sách và chú thích:

| Hình | Màn hình (đường dẫn) | Mô tả gợi ý | UC |
|---|---|---|---|
| 4.2 | Trang chủ, danh sách sản phẩm `/products` | Lọc theo danh mục, shop, chứng nhận, Green Score; nhãn xanh chỉ hiện khi có chứng nhận còn hiệu lực | UC-04 |
| 4.3 | Chi tiết sản phẩm `/products/:id` | Green Score theo từng tiêu chí, trọng số, minh chứng, lịch sử phiên bản đánh giá | UC-04 |
| 4.4 | Sản phẩm Shop C (INCOMPLETE) | Tự nhận "phân hủy sinh học 100%" nhưng thiếu tiêu chí bắt buộc → không công bố điểm | UC-09 |
| 4.5 | Seller: hồ sơ xanh `/seller/certifications` | Nộp minh chứng PDF/ảnh theo tiêu chí, xem Green Score dự kiến | UC-11 |
| 4.6 | Staff: kiểm duyệt xanh `/admin/green-moderation/:id` | Duyệt từng minh chứng, chấm điểm, tạo phiên bản GreenEvaluation mới | UC-09 |
| 4.7 | Giỏ hàng 2 shop `/cart` | Giỏ gom theo shop, kiểm tra tồn kho | UC-05 |
| 4.8 | Checkout `/checkout` | Chọn giao xe máy điện và bao bì xanh theo từng shop; thẻ CO2e từng đơn con và tổng, "tiết kiệm X g CO2e", điểm dự kiến | UC-06 |
| 4.9 | Kết quả thanh toán MOCK `/checkout/result` | 1 đơn tổng, 2 đơn con | UC-06, UC-16 |
| 4.10 | Seller: tiến độ giao hàng `/seller/shipments` | Bao bì khách chọn, xác nhận sẵn sàng giao | UC-12 |
| 4.11 | Staff: cập nhật mốc giao, giao thất bại, giao lại | Bước nhảy sai bị chặn; "Giao lại (lần 2/2)"; hết lượt chỉ còn hủy | UC-12, UC-17 |
| 4.12 | Chi tiết đơn khách `/orders/:id` | Dòng thời gian, CO2e, bao bì, +Green Coins khi giao xong, nút hủy đơn con | UC-07, UC-08 |
| 4.13 | Green Coins `/account/green-coins` | Số dư, cách nhận điểm, lịch sử sổ cái | UC-08 |
| 4.14 | Admin: thanh toán & hoàn tiền `/admin/payments` | Đối soát COD, xác nhận hoàn tiền (demo) | UC-19 |
| 4.15 | Admin: báo cáo `/admin/reports` | 6 chỉ số, biểu đồ CO2e phát thải/tiết kiệm theo ngày, bảng dữ liệu | UC-14 |
| 4.16 | Admin: tài khoản `/admin/users`, Green Coins `/admin/green-coins` | Đặt vai trò (audit log); quy tắc tích điểm có phiên bản | UC-13, UC-08 |

## 4.4. Cài đặt các luồng nghiệp vụ trọng tâm

### 4.4.1. Kiểm duyệt xanh và Green Score có phiên bản

Staff duyệt từng minh chứng theo tiêu chí; mỗi lần duyệt tạo một `green_evaluation` phiên bản mới, các phiên bản trước
chuyển SUPERSEDED (không sửa ngược lịch sử). Điểm là trung bình có trọng số, tính bằng số học nguyên (trọng số nhân 100)
để tránh sai số dấu phẩy động; thiếu tiêu chí bắt buộc → INCOMPLETE, không công bố điểm. Tác vụ định kỳ
(`green-expiry.scheduler.ts`, 30 phút/lần) chuyển chứng nhận/minh chứng hết hạn sang EXPIRED và tính lại điểm.

Đoạn mã 4.1. `backend/src/modules/shop-product/green-evaluation/green-score.ts` (rút gọn)

```ts
const details = ordered.map((criterion) => {
  const weightCents = cents(criterion.weight);          // trọng số × 100, số nguyên
  totalCents += weightCents;
  const evidence = pickEvidence(usable.filter((item) => item.criterionCode === criterion.code));
  const score = evidence ? (evidence.verifiedScore ?? 100) : 0;
  weightedTotal += weightCents * score;
  return { /* ... */ score, evidenceId: evidence?.id ?? null };
});
const weightedScore = totalCents === 0 ? 0 : fromCents(Math.round((weightedTotal * 100) / totalCents));
const missingRequired = details.filter((item) => item.isRequired && item.evidenceId === null);
const status = missingRequired.length ? 'INCOMPLETE' : 'PUBLISHED';
return { status, score: status === 'PUBLISHED' ? weightedScore : null, /* ... */ };
```

### 4.4.2. Tách đơn đa người bán trong một transaction

`CheckoutService.place` tạo Master Order, các Sub-order (mỗi shop một đơn con, UNIQUE `(master_order_id, shop_id)`),
Order Item, Payment, giữ tồn kho, trừ điểm và chụp CO2e trong **một transaction**: lỗi ở bất kỳ bước nào thì rollback
toàn bộ. `request_id` + `request_hash` (UNIQUE `(user_id, request_id)`) chặn đặt trùng khi người dùng bấm hai lần; giữ tồn
kho bằng câu cập nhật có điều kiện (đúng giá, còn đủ hàng, sản phẩm và shop còn ACTIVE).

Đoạn mã 4.2. `backend/src/modules/cart-order/checkout/checkout.service.ts` (rút gọn)

```ts
return this.db.$transaction(async (db) => {
  await lockCustomer(db, userId);                              // tuần tự hóa theo khách
  const prior = await db.masterOrder.findUnique({ where: { userId_requestId: { userId, requestId } } });
  if (prior) return requireSameRequest(prior, requestHash);    // bấm lại → trả đơn cũ
  const quote = await this.validation.quote(userId, input, db, input.address.province);
  for (const item of items) {                                  // giữ tồn kho có điều kiện
    const reserved = await db.product.updateMany({
      where: { id: item.productId, price: item.unitPrice, stock: { gte: item.quantity }, status: 'ACTIVE' },
      data: { stock: { decrement: item.quantity } },
    });
    if (!reserved.count) throw new ConflictException(`Giá, tồn kho... của ${item.name} đã thay đổi.`);
  }
  const order = await db.masterOrder.create({ data: { /* payment, subOrders + carbonMetric */ } });
  if (quote.pointsUsed) await this.ledger.debit(db, { type: 'SPEND', idempotencyKey: `spend:${order.id}`, /* ... */ });
  return order;
}, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
```

### 4.4.3. Carbon Footprint và Eco-Packaging

Báo giá checkout tính CO2e từng đơn con theo `E = W/1000 · D · EF_mode + EF_pack` và so với mốc "giao tiêu chuẩn + bao
bì mặc định"; khi đặt hàng, kết quả được lưu thành snapshot `carbon_metric` kèm phiên bản bộ hệ số. Bao bì là bảng tham
chiếu `packaging_option` (3 loại), mỗi đơn con lưu khóa ngoại tới bao bì đã chọn. Nguồn hệ số: `HE_SO_CARBON.md`.

Đoạn mã 4.3. `backend/src/modules/shipment-carbon/carbon/carbon-calculator.service.ts`

```ts
export function calculateCarbon(input: CarbonInput): CarbonEstimate {
  const weight = shipmentWeight(input.items);                  // món chưa khai báo → 500 g, đánh dấu ước lượng
  const distance = estimateDistance(input.originProvince, input.destinationProvince);
  const shippingGrams = shippingEmissionGrams(weight.grams, distance.km, input.shippingMethod);
  const totalGrams = shippingGrams + input.packaging.emissionGrams;
  const baselineGrams =
    shippingEmissionGrams(weight.grams, distance.km, 'STANDARD') + input.baselinePackaging.emissionGrams;
  return {
    /* ... */ shippingGrams, totalGrams, baselineGrams,
    savedGrams: baselineGrams - totalGrams, factorVersion: CARBON_FACTOR_VERSION,
  };
}
```

### 4.4.4. Vận chuyển theo máy trạng thái và Green Coins

Mọi bước chuyển trạng thái đơn con đi qua bảng `shipmentTransitions`; server tự suy ra nguồn mốc (Seller chỉ xác nhận
READY, Staff/Admin mô phỏng các mốc sau, cập nhật ngoại lệ bắt buộc lý do), giới hạn 2 lần giao thất bại và tổng hợp
trạng thái đơn tổng bằng `rollUpOrder` (bỏ qua đơn con đã hủy). Khi DELIVERED, sự kiện `order.delivered` được phát trong
transaction; listener Green Coins ghi bút toán EARN qua sổ cái idempotent.

Đoạn mã 4.4. `backend/src/modules/cart-order/sub-orders/sub-order.fsm.ts`

```ts
export const shipmentTransitions: Record<SubOrderStatus, SubOrderStatus[]> = {
  AWAITING_PAYMENT: [], PROCESSING: ['READY'], READY: ['IN_TRANSIT'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'DELIVERY_FAILED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED'],
  DELIVERY_FAILED: ['IN_TRANSIT', 'CANCELLED'],                // giao lại khi còn lượt, hoặc hủy
  DELIVERED: [], CANCELLED: [],
};
export function rollUpOrder(statuses: SubOrderStatus[]): MasterOrderStatus {
  const active = statuses.filter((status) => status !== 'CANCELLED');
  if (statuses.length && !active.length) return 'CANCELLED';
  if (active.length && active.every((status) => status === 'DELIVERED')) return 'COMPLETED';
  if (active.includes('DELIVERY_FAILED')) return 'DELIVERY_ISSUE';
  return active.some((s) => ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(s)) ? 'SHIPPING' : 'PROCESSING';
}
```

Đoạn mã 4.5. `backend/src/modules/green-coins/points/green-point-ledger.service.ts` (rút gọn)

```ts
const account = await this.lockAccount(tx, entry.userId);     // SELECT ... FOR UPDATE
const existing = await tx.greenPointTransaction.findUnique({ where: { idempotencyKey: entry.idempotencyKey } });
if (existing) return { applied: false, /* ... */ };            // lặp thao tác/webhook → không cộng lần 2
let delta = BigInt(sign * entry.points);
if (account.balance + delta < 0n) throw new ConflictException('Số dư Điểm xanh không đủ.');
const balanceAfter = account.balance + delta;
await tx.greenPointAccount.update({ where: { id: account.id }, data: { balance: balanceAfter } });
await tx.greenPointTransaction.create({ data: { type: entry.type, points: Number(delta), balanceAfter,
  idempotencyKey: entry.idempotencyKey, /* ... */ } });
```

## 4.5. Kiểm thử

### 4.5.1. Chiến lược

- **Unit test** cho hàm thuần và service với Prisma giả lập: công thức Green Score, Carbon, quy tắc tích điểm, máy trạng
  thái, chia giảm giá theo shop, sổ cái điểm, xác thực, phân quyền.
- **E2E test** khởi động toàn bộ `AppModule`, gọi HTTP thật bằng Supertest trên **MySQL test riêng** (cổng 3308, tên DB
  bắt buộc kết thúc `_test`, có guard từ chối chạy nhầm vào DB dev), migrate bằng chính các migration của dự án.
- Lệnh: `npm run test:unit`, `npm run test:e2e:db` (bật DB test, migrate, chạy E2E), độ bao phủ `npm run test:cov`.

### 4.5.2. Số lượng test và độ bao phủ

Bảng 4.3. Số test theo nhóm (tất cả đạt)

| Nhóm | Bộ test (suite) | Ca test |
|---|---|---|
| Unit — shop-product (tìm kiếm, sản phẩm Seller, Green Score, kiểm duyệt, tiêu chí, hết hạn, danh mục, DTO) | 10 | 81 |
| Unit — cart-order (giỏ, checkout, chia giảm giá, FSM, hủy đơn con) | 5 | 63 |
| Unit — shipment-carbon (vận chuyển, Ahamove, webhook, carbon) | 4 | 53 |
| Unit — auth-user, common (xác thực, JWT, guard, mật khẩu, địa chỉ, người dùng, cấu hình môi trường) | 8 | 79 |
| Unit — payment-refund (thanh toán, VNPAY Sandbox) | 2 | 30 |
| Unit — green-coins, reports | 4 | 29 |
| Unit — khác (guard chống chạy nhầm DB, health) | 2 | 9 |
| **Unit tổng** | **35** | **344** |
| E2E — xác thực, phân quyền | 1 | 47 |
| E2E — sản phẩm, lọc, yêu thích | 1 | 39 |
| E2E — kiểm duyệt xanh, Green Score | 1 | 21 |
| E2E — giỏ, checkout, thanh toán, vận chuyển, Green Coins, hủy, hoàn tiền | 1 | 17 |
| E2E — địa chỉ, ưu đãi, quy tắc điểm, báo cáo, đổi mật khẩu | 1 | 5 |
| E2E — health | 1 | 3 |
| **E2E tổng** | **6** | **132** |

Bảng 4.4. Độ bao phủ mã nguồn backend (không tính client Prisma sinh tự động)

| Đo trên | Câu lệnh | Nhánh | Hàm | Dòng |
|---|---|---|---|---|
| Unit test | 47,0% | 40,8% | 42,5% | 47,2% |
| E2E test | 87,5% | 69,4% | 89,8% | 89,3% |

Ghi chú: E2E chạy toàn bộ ứng dụng nên bao phủ cao hơn; nhánh lỗi hiếm (lỗi mạng sandbox, xung đột đồng thời) chủ yếu
được kiểm bằng unit test với dữ liệu giả lập.

### 4.5.3. Ca kiểm thử tiêu biểu

Bảng 4.5. Ca kiểm thử tiêu biểu

| Mã TC | UC | Đầu vào | Kết quả mong đợi | Test tương ứng | Kết quả |
|---|---|---|---|---|---|
| TC-01 | UC-02 | Đăng xuất rồi gọi API bằng token cũ | 401, `jti` nằm trong `revoked_token` | E2E `auth.e2e-spec.ts` (BM-03) | Đạt |
| TC-02 | UC-09 | Sản phẩm thiếu minh chứng tiêu chí bắt buộc / minh chứng bắt buộc hết hạn | GreenEvaluation INCOMPLETE, `score` NULL, ẩn điểm công khai | E2E `green-moderation.e2e-spec.ts` | Đạt |
| TC-03 | UC-06, UC-16 | Gửi 2 lần cùng `requestId` | Cùng một đơn, tồn kho chỉ trừ một lần | E2E `checkout-flow.e2e-spec.ts` | Đạt |
| TC-04 | UC-06 | Báo giá cùng giỏ: giao tiêu chuẩn vs xe máy điện + túi tái sử dụng | CO2e giảm, `savedGrams` = chênh lệch; điểm dự kiến 49 → 78 | E2E `checkout-flow.e2e-spec.ts` (Lõi xanh) | Đạt |
| TC-05 | UC-12 | Chuyển PROCESSING → DELIVERED | Bảng chuyển trạng thái không cho phép | Unit `sub-order.fsm.spec.ts` | Đạt |
| TC-06 | UC-12 | Đã giao thất bại 2 lần rồi chọn giao lại | 400 "…chỉ có thể hủy và hoàn hàng về shop", không ghi | Unit `shipments.service.spec.ts` | Đạt |
| TC-07 | UC-08 | Đơn con giao thành công; gửi lại DELIVERED | Đúng 1 bút toán EARN `earn:{subOrderId}` | E2E `checkout-flow.e2e-spec.ts`; unit `green-point-ledger.service.spec.ts` | Đạt |
| TC-08 | UC-07, UC-16 | Đơn 2 shop trả MOCK: 1 đơn con DELIVERED, hủy đơn con còn lại | Đơn tổng COMPLETED (không kẹt SHIPPING), hoàn kho, hoàn đúng phần điểm, Refund PENDING | E2E `checkout-flow.e2e-spec.ts` | Đạt |
| TC-09 | UC-19 | Admin xác nhận hoàn tiền 2 lần; Staff gọi API hoàn tiền | Refund COMPLETED, đúng 1 audit log; Staff 403 | E2E `checkout-flow.e2e-spec.ts` | Đạt |
| TC-10 | UC-14 | Khách gọi `/reports/overview` | 403; Admin/Staff 200, chuỗi đủ số ngày | E2E `green-account-admin.e2e-spec.ts` | Đạt |

Kết quả thực tế lấy từ lần chạy ngày 08/12/2026: `npm run test:unit` 35/35 suite, 344/344 ca; `npm run test:e2e:db`
6/6 suite, 132/132 ca.

### 4.5.4. Ba kịch bản E2E tiêu biểu

1. **Đặt hàng COD hai shop đến đối soát** (`checkout-flow.e2e-spec.ts`, ca "phân quyền theo mốc giao hàng…"): đặt đơn 2
   shop có voucher và bao bì tái chế cho shop A → kiểm tra 2 snapshot CO2e; Seller xác nhận READY, Staff mô phỏng các
   mốc, một đơn con giao thất bại rồi giao lại; đơn tổng COMPLETED, thanh toán COD chuyển PENDING_MANUAL_RECONCILIATION;
   đúng 1 bút toán EARN (shop A) với số điểm = ⌊tiền hàng thực trả/10.000⌋ + 5; Admin đối soát COD.
2. **Hủy đơn con và hoàn tiền** (ca "UC-07/UC-19: hủy 1 đơn con…"): đơn 2 shop dùng 100 điểm, thanh toán MOCK; shop A
   giao xong; khách hủy đơn con shop B → đơn tổng COMPLETED, tồn kho hoàn lại, bút toán REFUND đúng phần điểm, Refund
   PENDING; Staff bị 403 ở `/refunds`, Admin xác nhận 2 lần chỉ ghi 1 audit log.
3. **Kiểm duyệt xanh** (`green-moderation.e2e-spec.ts`): Seller nộp minh chứng, Staff duyệt từng tiêu chí, Green Score
   phiên bản mới; bộ tiêu chí đổi phiên bản không sửa đánh giá cũ.
