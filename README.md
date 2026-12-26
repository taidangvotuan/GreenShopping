# GreenShopping

Sàn thương mại điện tử dành cho sản phẩm xanh — monorepo **npm workspaces** gồm:

| Thư mục | Công nghệ | Cổng | Địa chỉ |
|---|---|---|---|
| `frontend/` | Next.js (App Router) + Tailwind CSS | `3000` | http://localhost:3000 |
| `backend/` | NestJS + Prisma 7 | `3001` | http://localhost:3001/api — Swagger: http://localhost:3001/api/docs |
| Docker | MySQL 8.4 + phpMyAdmin | `3307` / `8080` (đổi được qua `PMA_HOST_PORT`) | http://localhost:8080 |

> Hướng dẫn cài đặt chi tiết và xử lý lỗi thường gặp: xem [SETUP.md](SETUP.md).
> Mọi lệnh dưới đây chạy ở **thư mục gốc** của repo (PowerShell hoặc Git Bash đều được).


## 1. Yêu cầu

- Node.js **24.9** trở lên (dòng LTS 24; lý do xem [SETUP.md](SETUP.md#2-cài-công-cụ-trên-máy)), npm
- Docker Desktop (đang ở trạng thái *Engine running*)

## 2. Cài đặt lần đầu

```bash
npm install                                  # cài thư viện cho cả frontend + backend (một lần ở gốc)
cp backend/.env.example backend/.env         # PowerShell: Copy-Item backend\.env.example backend\.env
cp backend/.env.test.example backend/.env.test # cấu hình E2E: MySQL test riêng :3308, không phải DB dev
npm run db:up                                # bật MySQL :3307 + phpMyAdmin :8080 (đợi ~30s lần đầu)
npx -w backend prisma generate               # sinh Prisma Client
npx -w backend prisma migrate dev            # tạo bảng
npx -w backend prisma db seed                # tạo role; SEED_DEMO=true (backend/.env) thêm tài khoản mẫu + 28 sản phẩm xanh (prisma/data/products.json)
```

> **Lỗi `pool failed to retrieve a connection from pool` khi seed hoặc chạy backend:** tài khoản ứng dụng
> `green_app` chưa được tạo. Script [docker/mysql/init/01-grant-dev.sql](docker/mysql/init/01-grant-dev.sql)
> chỉ tự chạy khi volume MySQL còn trống, nên volume tạo từ trước sẽ thiếu tài khoản này. Chạy script thủ công
> (giữ nguyên dữ liệu), dùng Git Bash:
> `docker exec -i green-shopping-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < docker/mysql/init/01-grant-dev.sql`
> Hoặc xóa sạch DB rồi tạo lại: `docker compose down -v`, sau đó `npm run db:up`.

Frontend mặc định gọi API tại `http://localhost:3001/api`. Muốn đổi, tạo `frontend/.env.local`:

```bash
NEXT_PUBLIC_API_URL=http://localhost:3001/api
```

## 3. Chạy ở chế độ phát triển

**Chạy cả hai cùng lúc** (một terminal, log có tiền tố `[FE]` / `[BE]`):

```bash
npm run dev
```

**Hoặc chạy riêng từng phần** (mỗi lệnh một terminal):

```bash
# Backend — NestJS, tự khởi động lại khi sửa code
npm run start:dev -w backend

# Frontend — Next.js dev server
npm run dev -w frontend
```

> Chạy backend trước: frontend cần API ở cổng `3001` để đăng nhập, xem giỏ hàng, thanh toán.

### Xác thực email khi đăng ký

Đăng ký tài khoản mới phải nhập **mã 6 số gửi tới email**, đúng mã thì tài khoản mới được tạo. Tài khoản mẫu và tài khoản đã có đăng nhập bình thường.

- **Gửi email thật:** điền `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` trong `backend/.env` (với Gmail, `SMTP_PASS` là App Password) rồi khởi động lại backend. Cách lấy App Password: [SETUP.md](SETUP.md#gửi-mã-xác-thực-email-khi-đăng-ký).
- **Chưa có SMTP:** để trống các biến này, không có email nào được gửi, mã hiện trong log `[BE]`. `NODE_ENV=production` bắt buộc có SMTP.

Sau khi kéo code có phần này, chạy `npm install`, `npx -w backend prisma migrate deploy` và `npx -w backend prisma generate`.

### Thử thanh toán VNPAY Sandbox

1. [Đăng ký Merchant test](https://sandbox.vnpayment.vn/devreg) để lấy `TmnCode` và `HashSecret`.
2. Trong `backend/.env`, đặt `VNPAY_SANDBOX_ENABLED=true`, điền `VNPAY_SANDBOX_TMN_CODE` và `VNPAY_SANDBOX_HASH_SECRET`. Khi mở trình duyệt trên cùng máy với GreenShopping, dùng hai địa chỉ sau để thử **không cần ngrok**.

   ```dotenv
   VNPAY_SANDBOX_RETURN_URL=http://localhost:3001/api/payments/vnpay/return
   FRONTEND_URL=http://localhost:3000
   ```

3. Áp dụng migration mới và khởi động lại backend. Chọn **VNPAY Sandbox** cho đơn từ 5.000 ₫ đến 1.000.000.000 ₫, rồi dùng [thẻ kiểm thử VNPAY](https://sandbox.vnpayment.vn/apis/docs/gioi-thieu/) trên trang thanh toán.
4. Khi trình duyệt quay về cổng `3001`, backend kiểm tra chữ ký và số tiền trước khi ghi nhận giao dịch. Thành công, hủy, thất bại hay đang chờ xác nhận, bạn đều được đưa về **trang kết quả của đơn** (`/checkout/result`).

Nếu muốn nhận xác nhận cả khi khách đóng trình duyệt trước khi quay về, hãy đăng ký địa chỉ IPN qua HTTPS công khai với đường dẫn `/api/payments/vnpay/ipn` trong tài khoản Merchant test. Return và IPN đến theo thứ tự nào cũng chỉ ghi nhận một lần. Tham số sai chữ ký không làm thay đổi đơn hàng.

VNPAY Sandbox mặc định tắt, chỉ dùng ở môi trường phát triển và kiểm thử. Link thanh toán có hạn 15 phút. Hệ thống chờ thêm 5 phút cho IPN trước khi hoàn tồn kho và điểm cho đơn hết hạn. IPN báo thanh toán thành công đến sau khi đóng đơn được ghi vào nhật ký `VNPAY_LATE_SUCCESS` để đối soát thủ công trên Merchant Portal.

### Giao hàng xanh và đối soát COD

- Người bán nhập khối lượng giao hàng cho mỗi sản phẩm theo gram. Checkout tính tổng theo số lượng cho từng cửa hàng. Kiện đến 10 kg có thể chọn giao bằng xe máy điện mô phỏng. Kiện nặng hơn hoặc thiếu dữ liệu khối lượng sử dụng giao tiêu chuẩn.
- Ai cập nhật mốc nào: người bán xác nhận **Sẵn sàng giao**; Admin/Staff mô phỏng các mốc vận chuyển tiếp theo; vận đơn Ahamove Staging tự cập nhật (backend hỏi Ahamove mỗi 30 giây, hoặc nhận webhook nếu có đăng ký). Admin/Staff có thể **cập nhật ngoại lệ** (bắt buộc ghi lý do, nhật ký ghi `MANUAL`). Nếu Ahamove hủy vận đơn trước khi lấy hàng, người bán hoặc Admin/Staff tạo lại được tối đa 3 lần. Vận đơn Ahamove tạo lỗi, bị hủy hoặc chờ lấy hàng quá 1 giờ có thể được Admin/Staff **chuyển sang giao mô phỏng**.
- Đơn vị vận chuyển thu tiền COD khi giao hàng. Sau khi giao đủ và nhận tiền thu hộ, quản trị viên xác nhận trong **Quản lý thanh toán**. Mốc giao hàng và mốc đối soát COD được ghi riêng.

### Chuông thông báo

Người dùng đăng nhập thấy chuông trên thanh đầu trang, hiện tin 30 ngày gần nhất và tự làm mới mỗi 30 giây. Khách: kết quả thanh toán, hoàn tiền, tiến độ giao hàng, voucher đủ điều kiện. Người bán: đơn mới, đơn bị hủy, vận đơn Ahamove cần tạo lại. Staff/Admin: giao thất bại, vận đơn cần tạo lại; riêng Admin có yêu cầu hoàn tiền. Nội dung lấy từ lịch sử đơn hàng, bảng `notification_state` chỉ lưu mốc đã xem. Sau khi kéo code mới cần áp dụng migration và sinh lại Prisma Client.

### Mở shop

Tài khoản có vai trò **Người bán (Seller)** gửi hồ sơ trong **Kênh người bán → Shop của tôi → Mở shop**. Staff hoặc Admin duyệt hồ sơ. Admin cấp vai trò Người bán riêng qua `PATCH /api/users/:id/roles` với `{"role":"SELLER"}`.

## 4. Build & chạy bản production

```bash
# Backend
npm run build -w backend
npm run start:prod -w backend        # chạy dist/main

# Frontend
npm run build -w frontend
npm run start -w frontend            # phục vụ bản build ở cổng 3000
```

## 5. Kiểm tra code & kiểm thử

| Lệnh | Tác dụng |
|---|---|
| `npm run typecheck -w frontend` | Sinh lại kiểu route theo cây trang hiện tại (`next typegen`) rồi kiểm tra kiểu TypeScript cho frontend, bỏ qua kiểu của phiên `next dev` cũ |
| `npm run lint` | Lint backend và frontend bằng oxlint (type-aware); chạy riêng một phía: `-w backend` / `-w frontend` |
| `npm test` / `npm run test:all` | Unit + E2E backend; phần E2E tự bật MySQL test và `migrate deploy` trước khi chạy (**cần Docker**) |
| `npm run test:unit` | Chỉ unit test backend (không cần MySQL) |
| `npm test -w frontend` | Unit test logic thuần của frontend (`frontend/test/unit`, Jest + ts-jest có sẵn ở gốc, môi trường node) |
| `npm run test:e2e:db` | Chỉ E2E: bật MySQL test → `migrate deploy` → chạy E2E |
| `npm run test:e2e -w backend` | Chỉ chạy E2E (**MySQL test phải đang chạy**: `npm run db:test:up`) |
| `npm run test:e2e -w backend -- auth` | Chỉ chạy E2E luồng đăng ký / đăng nhập |
| `npm run gen:api` | Sinh lại kiểu API cho frontend từ Swagger (**cần backend đang chạy**) |

> E2E chạy trên **MySQL test riêng** (`127.0.0.1:3308`, database `greenshopping_test`, xem
> [docker-compose.test.yml](docker-compose.test.yml)) và đọc cấu hình từ `backend/.env.test`.
> [backend/test/test-database-guard.ts](backend/test/test-database-guard.ts) **từ chối chạy** nếu `DATABASE_URL`
> hoặc `MIGRATION_DATABASE_URL` không trỏ tới database có tên kết thúc bằng `_test`, nên test không bao giờ
> ghi vào DB dev `green_shopping`. Chi tiết dựng DB test: [MIGRATE_E2E_LOG.md](docs/report/MIGRATE_E2E_LOG.md).

## 6. Tài khoản mẫu (sau khi seed với `SEED_DEMO=true`, chỉ dùng trên máy phát triển)

| Vai trò | Email | Mật khẩu | Màn hình sau đăng nhập |
|---|---|---|---|
| Customer (có lịch sử 36 đơn, 1.240 Green Coins) | `customer@greenshopping.vn` | `Customer@123` | Trang chủ cửa hàng |
| Customer mới (0 điểm) | `customer2@greenshopping.vn` | `Customer@123` | Trang chủ cửa hàng |
| Seller — Shop A Mộc Living, Tre Việt | `seller@greenshopping.vn` | `Seller@123` | `/seller/dashboard` |
| Seller — Shop B EcoLife (chứng nhận còn 3 ngày) | `seller2@greenshopping.vn` | `Seller@123` | `/seller/dashboard` |
| Seller — Shop C GreenHome (sản phẩm INCOMPLETE) | `seller3@greenshopping.vn` | `Seller@123` | `/seller/dashboard` |
| Staff | `staff@greenshopping.vn` | `Staff@123` | `/admin/dashboard` (bản Staff) |
| Admin | `admin@greenshopping.vn` | `Admin@123` | `/admin/dashboard` |

Chủ shop Shop B/C chỉ được gán khi seed tạo mới shop (DB trống). Kịch bản và số liệu nền: `backend/prisma/seed-demo.ts`.

### Chuẩn bị buổi demo (kế hoạch nước rút, mục 3.2)

1. Đặt `SEED_DEMO=true`, `PAYMENT_MOCK_ENABLED=true`, `VNPAY_SANDBOX_ENABLED=false`, `AHAMOVE_STAGING_ENABLED=false`
   trong `backend/.env` (demo dùng thanh toán và vận chuyển mô phỏng, không phụ thuộc mạng).
2. Làm sạch DB dev rồi seed lại: `npx -w backend prisma migrate reset` → `npx -w backend prisma db seed`
   (lệnh reset xóa toàn bộ dữ liệu dev). Seed tạo 36 đơn lịch sử trong 14 ngày gần nhất cho biểu đồ CO2e.
3. Mở sẵn 3 cửa sổ ẩn danh: Customer, Seller, Staff/Admin.
4. Nếu demo cả bước đăng ký: cấu hình `SMTP_*` và thử nhận mã trước, hoặc để trống để đọc mã trong log `[BE]`.

## 7. Lệnh Docker / Database thường dùng

| Lệnh | Tác dụng |
|---|---|
| `npm run db:up` | Bật MySQL + phpMyAdmin |
| `npm run db:down` | Tắt container (giữ dữ liệu) |
| `npm run db:test:up` / `npm run db:test:down` | Bật / tắt MySQL test riêng cho E2E (cổng `3308`; tắt vẫn giữ dữ liệu) |
| `docker compose down -v` | Tắt và **xóa toàn bộ dữ liệu** DB |
| `npx -w backend prisma migrate reset` | Xóa sạch DB, chạy lại toàn bộ migration. Prisma 7 **không** tự seed → chạy tiếp `npx -w backend prisma db seed` |
| `npx -w backend prisma studio` | Giao diện xem/sửa dữ liệu trên trình duyệt |
