# Báo cáo: Tích hợp và kiểm thử Ahamove Staging (vận chuyển)

**Ngày:** 05/12/2026  
**Phạm vi:** Luồng giao hàng tiêu chuẩn của GreenShopping kết nối với API thử nghiệm (Staging) của Ahamove  
**Trạng thái:** Đã cấu hình xong và đã kiểm chứng kênh nhận webhook. Chưa chạy trọn một vận đơn thật trên Ahamove.

---

## 1. Mục tiêu

Trước đây toàn bộ hành trình giao hàng chỉ là mô phỏng nội bộ. Mục tiêu của đợt này là cho đơn **Giao hàng tiêu chuẩn** đi qua một đơn vị vận chuyển thật ở môi trường thử nghiệm:

1. Khi người bán xác nhận "sẵn sàng giao", hệ thống tự tạo vận đơn trên Ahamove Staging.
2. Ahamove gửi các mốc (đã lấy hàng, đang giao, giao thành công hoặc thất bại) về GreenShopping qua **webhook**.
3. Người mua thấy các mốc đó trong chi tiết đơn hàng.

Giao bằng xe điện (giao xanh) vẫn dùng trình mô phỏng nội bộ.

## 2. Thiết kế tích hợp

Mã tích hợp nằm trong commit `2fe6703` (03/12/2026). Đợt kiểm thử này **không sửa mã nguồn**, chỉ cấu hình môi trường.

### 2.1 Thành phần

| Thành phần | Tệp | Vai trò |
|---|---|---|
| Adapter Ahamove | `backend/src/modules/shipment-carbon/shipments/providers/ahamove-staging.adapter.ts` | Lấy access token, tạo vận đơn (`POST /v3/orders`), tra cứu vận đơn |
| Dịch vụ gửi vận đơn | `.../shipments/ahamove-dispatch.service.ts` | Quản lý trạng thái tạo vận đơn: `PENDING → CREATING → CREATED / FAILED / UNKNOWN` |
| Webhook | `.../shipments/ahamove-webhook.controller.ts` | Endpoint `POST /api/shipments/webhooks/ahamove`, xác thực bằng header bí mật |
| Bộ chuyển trạng thái | `.../shipments/ahamove-webhook-event.ts` | Đổi trạng thái Ahamove thành mốc giao hàng của GreenShopping |
| Kiểm tra cấu hình | `backend/src/common/config/env.validation.ts` | Backend không khởi động nếu thiếu hoặc sai biến `AHAMOVE_STAGING_*` |
| Giao diện | `frontend/src/features/shipment-carbon/components/shipment-tracking.tsx`, `.../cart-order/components/order-status-timeline.tsx` | Màn hình Seller tạo/tra cứu vận đơn; timeline cho người mua |
| CSDL | migration `20261203090000_ahamove_staging_shipments` | Thêm `provider`, `dispatch_status`, thời điểm tạo và thời điểm trạng thái vào bảng `shipment` |

### 2.2 Luồng xử lý

```mermaid
sequenceDiagram
    participant KH as Người mua
    participant S as Seller
    participant BE as Backend GreenShopping
    participant AH as Ahamove Staging
    KH->>BE: Đặt đơn (Giao hàng tiêu chuẩn)
    S->>BE: "Sẵn sàng giao và tạo vận đơn"
    BE->>AH: POST /v3/accounts/token, rồi POST /v3/orders
    AH-->>BE: order_id (mã vận đơn)
    Note over AH: Giả lập lấy hàng / giao hàng trên Ahamove
    AH->>BE: Webhook + header X-Ahamove-Webhook-Token
    BE->>BE: Kiểm tra token, đổi trạng thái, lưu lịch sử
    KH->>BE: Xem chi tiết đơn → thấy mốc "Ahamove Staging"
```

### 2.3 Ánh xạ trạng thái

| Ahamove gửi | GreenShopping hiển thị |
|---|---|
| `IDLE`, `ASSIGNING`, `ACCEPTED` | Sẵn sàng giao |
| `IN PROCESS` | Đang vận chuyển |
| `IN PROCESS` + `COMPLETING` | Đang giao |
| Điểm giao `COMPLETED` | Đã giao |
| Điểm giao `FAILED`, hoàn hàng, hoặc đơn bị hủy | Giao thất bại |

### 2.4 Các biện pháp an toàn trong thiết kế

- **Chỉ chạy trong môi trường thử nghiệm.** Backend từ chối bật Ahamove khi `NODE_ENV=production` và chỉ chấp nhận khóa bắt đầu bằng `sk_test_`.
- **Không gửi dữ liệu khách hàng thật.** Vận đơn dùng địa chỉ và số điện thoại mẫu cấu hình sẵn, tiền thu hộ (COD) luôn bằng 0.
- **Chống tạo vận đơn trùng.** Nếu không rõ kết quả tạo vận đơn (mất mạng, quá 8 giây), hệ thống chỉ **tra cứu** chứ không gửi lại lệnh tạo.
- **Xác thực webhook.** Callback phải mang đúng token bí mật. Token được so sánh với thời gian hằng định để tránh dò token qua thời gian phản hồi.
- **Trạng thái chỉ đi tiến.** Callback đến trễ, có thời điểm cũ hơn mốc đã lưu, sẽ bị bỏ qua. Người bán và nhân viên không thể tự sửa mốc của vận đơn Ahamove.
- **Không đối soát COD thật.** Đơn đi qua Ahamove Staging không bị chuyển sang trạng thái chờ đối soát tiền.

## 3. Các việc đã làm ngày 05/12

| # | Việc | Kết quả |
|---|---|---|
| 1 | Đọc mã tích hợp và viết hướng dẫn thử từng bước (cấu hình, migration, webhook, tạo đơn, giả lập) | Hoàn thành |
| 2 | Cấu hình `backend/.env`: bật cờ Staging, API key, số điện thoại tài khoản, mã dịch vụ `SGN-BIKE`, địa chỉ mẫu lấy/giao, token webhook | Backend khởi động được, không còn lỗi cấu hình |
| 3 | Tạo token webhook ngẫu nhiên 64 ký tự hex bằng `crypto.randomBytes(32)` | Token do nhóm tự tạo, Ahamove không cấp |
| 4 | Mở đường hầm công khai bằng **ngrok v3** để Ahamove gọi được backend chạy trên máy | Có domain cố định `*.ngrok-free.dev` trỏ về `localhost:3001` |
| 5 | Kiểm thử webhook qua URL công khai (mục 4.2) | 4/4 trường hợp đúng như thiết kế |
| 6 | Chạy lại unit test của phần Ahamove (mục 4.1) | 18/18 đạt |

### 3.1 Sự cố gặp phải và cách xử lý

| Sự cố | Nguyên nhân | Cách xử lý |
|---|---|---|
| Extension "ngrok for VSCode" báo *There was an error starting your tunnel* | Chưa gắn authtoken (`ERR_NGROK_4018`). Ngoài ra extension tải về ngrok **2.3.41** (bản v2 cũ) | Dùng ngrok v3 chạy trong terminal, sau đó gắn authtoken |
| Trang ngrok báo `ERR_NGROK_8012` | Backend không chạy: đã bật `AHAMOVE_STAGING_ENABLED=true` nhưng 7 biến còn lại đang rỗng nên backend thoát ngay | Điền đủ các biến `AHAMOVE_STAGING_*` |
| Backend báo API key sai dù đã dán `sk_test_…` | Khóa được copy từ dạng **bị che** trên trang quản trị, chứa 12 ký tự `•` (U+2022) | Copy lại khóa đầy đủ bằng nút Copy hoặc hiện khóa |
| Không rõ nên ghi địa chỉ 3 cấp hay 2 cấp | Từ 01/07/2025 không còn cấp quận/huyện. Dự án lưu địa chỉ dạng Phường + Tỉnh/Thành | Dùng địa chỉ 2 cấp. Nếu Ahamove không dò được vị trí thì thêm tên quận cũ |
| Mở URL webhook trên trình duyệt thấy `Cannot GET` | Trình duyệt gửi GET, còn webhook chỉ nhận POST | Đây là hành vi đúng. Kiểm thử bằng POST (mục 4.2) |

## 4. Kết quả kiểm thử

### 4.1 Unit test

```
npm run test:unit -- test/unit/ahamove-staging.adapter.spec.ts test/unit/ahamove-webhook.spec.ts test/unit/shipments.service.spec.ts
Test Suites: 3 passed, 3 total
Tests:       18 passed, 18 total
```

Lưu ý: nếu chạy bằng `npx jest` trực tiếp thì sẽ lỗi *Must use import to load ES Module*. Phải dùng script `test:unit` vì dự án cần cờ `--experimental-vm-modules`.

### 4.2 Webhook qua đường hầm ngrok

Gửi `POST https://<domain>.ngrok-free.dev/api/shipments/webhooks/ahamove`:

| Trường hợp | Mong đợi | Thực tế |
|---|---|---|
| Không gửi token | 401 | **401**, "Không thể xác thực webhook Ahamove." |
| Sai token | 401 | **401** |
| Đúng token, dữ liệu hợp lệ | 200 | **200**, `{"received": true}` |
| Đúng token, dữ liệu sai định dạng | 400 | **400**, "Dữ liệu webhook Ahamove không hợp lệ." |

Kết quả này xác nhận 4 điều: đường hầm hoạt động, backend đã bật chế độ Ahamove, token khớp, và bộ kiểm tra dữ liệu đầu vào hoạt động.

## 5. Việc còn lại (chưa kiểm chứng)

- [ ] Gọi `POST /v3/accounts/token` để xác nhận API key và số điện thoại với Ahamove. Hiện mới biết **định dạng** hợp lệ.
- [ ] Đăng ký webhook trên trang quản lý tích hợp Ahamove: phương thức POST, xác thực kiểu API Key, header `X-Ahamove-Webhook-Token`, để trống Scheme.
- [ ] Tạo đơn mẫu (Giao hàng tiêu chuẩn, COD). Seller bấm **Sẵn sàng giao và tạo vận đơn**, kiểm tra mã vận đơn Ahamove.
- [ ] Dùng **Giả lập đơn hàng** trên Ahamove cho hai nhánh: giao thành công và giao thất bại.
- [ ] Người mua kiểm tra timeline có các mốc với nguồn "Ahamove Staging".
- [ ] Chụp màn hình từng bước để đưa vào báo cáo cuối kỳ.

## 6. Giới hạn

- Chỉ là môi trường **thử nghiệm**: không có tài xế thật, không thu tiền thật.
- Webhook phụ thuộc vào máy đang chạy backend và ngrok. Tắt máy hoặc tắt ngrok thì Ahamove không gửi được callback. Từ 21/12/2026, backend tự hỏi Ahamove trạng thái các vận đơn chưa giao xong mỗi 30 giây, nên GreenShopping không còn bắt buộc có webhook và ngrok (bộ kiểm thử tích hợp của Ahamove vẫn cần webhook trả 2xx); khi bật lại máy, trạng thái hiện tại được lấy bù.
- Địa chỉ 2 cấp có thể chưa được Ahamove dò chính xác (cần thử thực tế).
- Giao xanh (xe điện) vẫn là mô phỏng.

## 7. Tái hiện nhanh

```powershell
# 1. Migration và Prisma Client (chạy trong backend/)
cd backend; npx prisma migrate deploy; npx prisma generate; cd ..

# 2. Chạy ứng dụng (xem SETUP.md mục 6), sau đó mở đường hầm
ngrok http 3001

# 3. Kiểm thử webhook (token đọc từ .env, không in ra)
$tok = (Select-String backend\.env -Pattern '^AHAMOVE_STAGING_WEBHOOK_TOKEN=(.*)$').Matches[0].Groups[1].Value.Trim()
Invoke-RestMethod -Method Post -Uri 'https://<domain>.ngrok-free.dev/api/shipments/webhooks/ahamove' `
  -Headers @{ 'X-Ahamove-Webhook-Token' = $tok; 'ngrok-skip-browser-warning' = '1' } `
  -ContentType 'application/json' -Body '{"_id":"TEST","status":"IDLE"}'
```

Hướng dẫn đầy đủ nằm ở [SETUP.md, mục "Thử luồng vận đơn với Ahamove Staging"](../../SETUP.md).
