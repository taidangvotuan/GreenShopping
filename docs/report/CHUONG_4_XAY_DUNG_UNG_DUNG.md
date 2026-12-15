# Chương 4. XÂY DỰNG ỨNG DỤNG

> Bản đối chiếu ngày 14/12/2026 trên nhánh `voyager`. Phần cần nhóm tự làm đánh dấu **[Nhóm]**.

## 4.1. Môi trường và công cụ phát triển

Bảng 4.1. Công cụ và phiên bản sử dụng

| Nhóm | Công cụ (phiên bản) | Vai trò trong đồ án |
|---|---|---|
| Ngôn ngữ, runtime | TypeScript 6.0 (backend), 5.9 (frontend); Node.js 24 | Một ngôn ngữ có kiểu tĩnh cho cả hai phía |
| Frontend | Next.js 16.4 (App Router), React 19.3, Tailwind CSS 4.3 | Giao diện Storefront, kênh Người bán, khu Quản trị; middleware phân quyền theo vai trò |
| Truy vấn dữ liệu FE | TanStack Query 5, Axios, Zod 4, React Hook Form | Bộ nhớ đệm phía client, kiểm tra biểu mẫu |
| Biểu đồ | Recharts 3 | Biểu đồ CO2e theo ngày ở trang Báo cáo |
| Backend | NestJS 12 (modular monolith), class-validator, Passport JWT, @nestjs/event-emitter, @nestjs/schedule, Swagger | REST API `/api`, kiểm tra dữ liệu vào, xác thực, sự kiện miền, tác vụ định kỳ, tài liệu API `/api/docs` |
| ORM | **Prisma ORM 7.10** (schema chia 7 tệp theo miền, adapter MariaDB) | Ánh xạ 39 bảng, quản lý 21 migration, truy vấn có kiểu và giao dịch |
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
  API_MODULES -->|Prisma ORM 7| DB[(MySQL 8.4 InnoDB\n39 bảng)]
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
| auth-user | UC-01, UC-02, UC-03, UC-13 | Tuấn Tài | 16 |
| shop-product | UC-04, UC-09, UC-10, UC-11, UC-15, UC-20, UC-22 | Tuấn Tài | 57 |
| cart-order | UC-05, UC-06, UC-07, UC-16, UC-21 | Thái Bình | 14 |
| payment-refund | UC-06 (thanh toán), UC-19 | Thái Bình | 8 |
| shipment-carbon | UC-12, UC-17, Carbon Footprint | Thái Bình | 6 |
| green-coins | UC-08 | Tuấn Tài | 5 |
| promotion | UC-18 | Thái Bình | 5 |
| reports | UC-14 | Tuấn Tài | 1 |
| *Tổng* |  |  | **112** endpoint nghiệp vụ |

Ngoài 112 endpoint nghiệp vụ, ứng dụng có một endpoint kiểm tra dịch vụ. Backend xác thực bằng JWT
(HS256, hạn mặc định 30 phút) và phân quyền theo bốn vai trò CUSTOMER, SELLER, STAFF, ADMIN.
Mỗi yêu cầu cần xác thực đều kiểm tra trạng thái và vai trò hiện tại trong CSDL cùng danh sách token đã thu hồi
(`revoked_token`). Vì thế, khóa tài khoản hoặc đổi vai trò có hiệu lực từ yêu cầu kế tiếp.
Frontend giới hạn đường dẫn theo `shared/lib/route-permissions.ts`.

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
| 4.10 | Đơn của Seller `/seller/shipments` | Xem bao bì khách chọn. Seller xác nhận sẵn sàng giao hoặc hủy đơn con đang xử lý kèm lý do. | UC-12 |
| 4.11 | Staff: cập nhật mốc giao, giao thất bại, giao lại | Bước nhảy sai bị chặn; "Giao lại (lần 2/2)"; hết lượt chỉ còn hủy | UC-12, UC-17 |
| 4.12 | Chi tiết đơn khách `/orders/:id` | Lịch sử, CO2e, bao bì, Green Coins, hủy đơn con hoặc toàn bộ đơn khi đủ điều kiện | UC-07, UC-08 |
| 4.13 | Green Coins `/account/green-coins` | Số dư, cách nhận điểm, lịch sử sổ cái | UC-08 |
| 4.14 | Admin: thanh toán & hoàn tiền `/admin/payments` | Đối soát COD, xác nhận hoàn tiền (demo) | UC-19 |
| 4.15 | Admin: báo cáo `/admin/reports` | 6 chỉ số, biểu đồ CO2e phát thải/tiết kiệm theo ngày, bảng dữ liệu | UC-14 |
| 4.16 | Tài khoản `/admin/users` và Green Coins `/admin/green-coins` | Admin quản lý vai trò và trạng thái tài khoản. Hộp xác nhận yêu cầu nhập lý do khi khóa hoặc mở khóa. Quy tắc tích điểm có phiên bản. | UC-13, UC-08 |

Các màn hình bổ sung để minh họa chức năng quản lý ưu đãi và đơn hàng

| Màn hình | Thao tác và kết quả | UC |
|---|---|---|
| Đăng ký `/register?ref=MÃ` và Mời bạn bè `/account/referrals` | Liên kết tự điền mã mời. Người mời xem mã cá nhân, sao chép liên kết và theo dõi từng lời mời. | UC-01, UC-18 |
| Quản lý ưu đãi `/admin/promotions` | Admin cấu hình đối tượng, giới hạn lượt, số người cần mời và ngưỡng Green Score tùy chọn. | UC-18 |
| Ưu đãi `/promotions` và giỏ hàng `/cart` | Khách xem điều kiện và số lượt đã dùng. Khi thay đổi sản phẩm đã chọn, giỏ hàng tính lại khoản giảm. | UC-18 |
| Tra cứu đơn `/admin/orders` và chi tiết `/admin/orders/:id` | Staff và Admin tìm theo mã đơn hoặc số điện thoại người nhận, lọc theo shop, trạng thái đơn, trạng thái thanh toán và ngày đặt. Màn hình chỉ cho phép xem. | UC-21 |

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
Order Item, Payment, ghi lượt voucher, giữ tồn kho, trừ điểm và lưu CO2e trong **một giao dịch**. Nếu có lỗi, hệ thống hoàn tác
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
  const order = await db.masterOrder.create({
    data: {
      /* payment, subOrders + carbonMetric, ... */
      redemption: quote.promotionId ? { create: { promotionId: quote.promotionId, userId } } : undefined,
    },
  });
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

Khi đơn con còn `PROCESSING`, Seller có thể xác nhận `READY` hoặc hủy đơn con của shop kèm lý do.
Staff và Admin mô phỏng các mốc tiếp theo. Sau hai lần giao thất bại, họ chỉ có thể hủy và hoàn hàng về shop.
Backend đối chiếu mốc mới với `shipmentTransitions` và tổng hợp trạng thái đơn tổng bằng `rollUpOrder`, bỏ qua
đơn con đã hủy. Khi đơn con chuyển sang `DELIVERED`, sự kiện `order.delivered` xác nhận lời mời còn chờ và ghi
bút toán `EARN` nếu khách được cộng điểm. Các cập nhật này nằm trong cùng giao dịch với trạng thái giao hàng.

Đoạn mã 4.4. `backend/src/modules/cart-order/sub-orders/sub-order.fsm.ts`

```ts
export const shipmentTransitions: Record<SubOrderStatus, SubOrderStatus[]> = {
  AWAITING_PAYMENT: [], PROCESSING: ['READY', 'CANCELLED'], READY: ['IN_TRANSIT'],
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

### 4.4.5. Voucher theo tài khoản và Green Score

Khi đăng ký bằng mã mời hợp lệ, hệ thống tạo lời mời ở trạng thái `PENDING`. Khi người được mời nhận thành công
đơn con đầu tiên, hệ thống đổi trạng thái thành `QUALIFIED` và lưu thời điểm. Các lần giao sau không làm tăng số
bạn đã mời. Người mời có thể dùng voucher `REFERRER` sau khi đạt số bạn tối thiểu. Người được mời có thể dùng
voucher `NEW_CUSTOMER` nếu chưa có đơn tổng nào còn hiệu lực. Đơn đang chờ thanh toán vẫn tính là đơn còn hiệu lực.

Khi khách chọn mã, hệ thống kiểm tra thời hạn, tiền hàng tối thiểu, đối tượng và số lượt `APPLIED` của tài khoản.
Nếu có ngưỡng Green Score, ít nhất một sản phẩm khách chọn mua phải có điểm công khai đạt ngưỡng và chứng nhận
đã duyệt còn hiệu lực. Sản phẩm chưa chọn trong giỏ không được tính. Khi đặt hàng, hệ thống khóa dòng tài khoản,
báo giá lại và kiểm tra lại ngưỡng điểm sau khi giữ kho. Khóa này ngăn hai đơn đặt đồng thời cùng hưởng ưu đãi
khách mới. Mỗi đơn tổng có nhiều nhất một bản ghi `promotion_redemption`.

### 4.4.6. Hủy đơn và hoàn lượt voucher

Khách có thể hủy từng đơn con đang xử lý. Với thao tác hủy toàn bộ, hệ thống khóa đơn tổng và kiểm tra mọi
đơn con còn `PROCESSING` trước khi ghi thay đổi. Nếu bất kỳ đơn con nào không thỏa điều kiện, hệ thống trả
HTTP 409 và giữ nguyên dữ liệu. Nếu đủ điều kiện, tất cả đơn con được hủy trong một giao dịch.

Khách hàng, Seller và bộ phận vận hành cùng sử dụng hàm `cancelSubOrderInTransaction` sau khi kiểm tra quyền
và trạng thái tương ứng. Hàm này ghi người hủy và lý do, hoàn kho, hoàn phần điểm đã dùng, giảm số tiền COD
còn phải thu hoặc tạo `Refund` ở trạng thái `PENDING` cho phần đã trả trực tuyến có giá trị dương. Hủy một phần
vẫn giữ lượt voucher. Khi hủy đơn con còn hiệu lực cuối cùng hoặc khi thanh toán trực tuyến thất bại, bị hủy hay hết hạn,
hệ thống chuyển lượt sang `RELEASED`.

## 4.5. Kiểm thử

### 4.5.1. Chiến lược

- **Unit test** cho hàm thuần và service với Prisma giả lập: công thức Green Score, Carbon, quy tắc tích điểm, máy trạng
  thái, chia giảm giá theo shop, sổ cái điểm, xác thực, phân quyền.
- **E2E test** khởi động toàn bộ `AppModule`, gọi HTTP thật bằng Supertest trên **MySQL test riêng** (cổng 3308, tên DB
  bắt buộc kết thúc `_test`, có guard từ chối chạy nhầm vào DB dev), migrate bằng chính các migration của dự án.
- Từ thư mục gốc, chạy `npm run test:unit -w backend` để kiểm thử đơn vị và `npm run test:e2e:db -w backend` để khởi động MySQL test, áp dụng migration và chạy E2E.

### 4.5.2. Số lượng test và độ bao phủ

Bảng 4.3. Số test theo nhóm (tất cả đạt)

| Nhóm | Bộ test (suite) | Ca test |
|---|---|---|
| Unit — shop-product (tìm kiếm, sản phẩm Seller, Green Score, kiểm duyệt, tiêu chí, hết hạn, danh mục, DTO) | 10 | 86 |
| Unit — cart-order (giỏ, đặt hàng, phân bổ giảm giá, trạng thái, hủy và tra cứu đơn) | 6 | 67 |
| Unit — shipment-carbon (vận chuyển, Ahamove, webhook, carbon) | 4 | 53 |
| Unit — auth-user, common (xác thực, JWT, guard, mật khẩu, địa chỉ, người dùng, cấu hình môi trường) | 8 | 80 |
| Unit — payment-refund (thanh toán, VNPAY Sandbox) | 2 | 33 |
| Unit — green-coins, reports | 4 | 29 |
| Unit — promotion (điều kiện voucher theo tài khoản, lượt dùng và điểm xanh) | 1 | 9 |
| Unit — khác (guard chống chạy nhầm DB, health) | 2 | 9 |
| **Unit tổng** | **37** | **366** |
| E2E — xác thực, phân quyền và khóa tài khoản | 1 | 51 |
| E2E — sản phẩm, lọc, yêu thích | 1 | 39 |
| E2E — kiểm duyệt xanh, Green Score | 1 | 27 |
| E2E — giỏ, voucher, lời mời, đặt hàng, thanh toán, vận chuyển, điểm, hủy, hoàn tiền và tra cứu đơn | 1 | 43 |
| E2E — địa chỉ, ưu đãi, quy tắc điểm, báo cáo, đổi mật khẩu | 1 | 5 |
| E2E — health | 1 | 3 |
| **E2E tổng** | **6** | **168** |

Bảng 4.4. Độ bao phủ mã nguồn backend (không tính client Prisma sinh tự động)

| Đo trên | Câu lệnh | Nhánh | Hàm | Dòng |
|---|---|---|---|---|
| Unit test | 47,75% | 42,00% | 43,09% | 47,79% |
| E2E test | 88,38% | 71,68% | 90,66% | 90,09% |

Hai lần đo dùng cùng phạm vi `src/**/*.ts`, loại trừ `src/generated/**` và `src/**/*.spec.ts`.
Kết quả E2E bao gồm các tình huống đặt đơn đồng thời, hủy đơn khi Seller xác nhận sẵn sàng giao
và hai Admin đồng thời thay đổi quyền hoặc trạng thái của nhau.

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
| TC-10 | UC-14 | Khách gọi `/reports/overview` | 403. Admin/Staff nhận 200 và chuỗi đủ số ngày | E2E `green-account-admin.e2e-spec.ts` | Đạt |
| TC-11 | UC-01, UC-18 | Người được mời đăng ký rồi nhận hàng thành công | Lời mời chuyển từ `PENDING` sang `QUALIFIED` đúng một lần, kể cả khi đơn không phát điểm | E2E `checkout-flow.e2e-spec.ts` | Đạt |
| TC-12 | UC-07 | Khách yêu cầu hủy toàn bộ khi đã có đơn con `READY` | 409. Trạng thái, tồn kho, điểm và thanh toán giữ nguyên | E2E `checkout-flow.e2e-spec.ts` | Đạt |
| TC-13 | UC-12 | Seller hủy đơn con của shop trong đơn nhiều shop | Hoàn đúng tồn kho và điểm, tạo yêu cầu hoàn tiền hoặc giảm COD cho phần đã hủy | E2E `checkout-flow.e2e-spec.ts` | Đạt |
| TC-14 | UC-13 | Admin khóa tài khoản đang đăng nhập, sau đó mở khóa | Token đang dùng nhận 401 khi bị khóa. Khách đăng nhập lại được sau khi mở khóa. Nhật ký ghi đủ hai lần thay đổi | E2E `auth.e2e-spec.ts` | Đạt |
| TC-15 | UC-18 | Hai đơn đồng thời dùng mã khách mới | Chỉ một đơn dùng được mã. Hủy toàn bộ đơn đó trả lại lượt | E2E `checkout-flow.e2e-spec.ts` | Đạt |
| TC-16 | UC-18 | Chỉ sản phẩm chưa chọn có Green Score đạt ngưỡng | Không giảm giá. Khi chọn thêm sản phẩm đạt ngưỡng, mã áp dụng được | E2E `checkout-flow.e2e-spec.ts` | Đạt |
| TC-17 | UC-21 | Admin và Staff tìm theo mã đơn hoặc số điện thoại, kết hợp tên shop, ngày đặt và trạng thái | Kết quả đúng bộ lọc, tính đủ ngày Việt Nam. Customer và Seller bị từ chối truy cập | E2E `checkout-flow.e2e-spec.ts` | Đạt |

Ngày 14/12/2026, cả 366 ca kiểm thử đơn vị trong 37 bộ và 168 ca E2E trong 6 bộ đều đạt. Tổng cộng có 534 ca.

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
