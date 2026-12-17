# Green Shopping · Nghiệm thu sau Đợt 4

Ngày 17/12/2026 · Nhánh `voyager` · Mức nền `d27ff96` ngày 15/12/2026

Đã kéo `main` và đồng bộ `voyager` bằng fast-forward đến `a68a7a4`. Bản này đã có `7385c56` sửa GS-17. Đợt 4 bổ sung `cc34432` để thao tác thả tim chỉ cập nhật đúng sản phẩm của người đang xem và `a55e61f` để cải thiện giao diện. Hai commit này không thay đổi backend, schema hay hợp đồng API.

**Kết quả chính** — Trên trình duyệt, người mua bấm tim A rồi B. API trả 200 cho B trước khi A nhận lỗi 503 sau 6,5 giây. A trở về 0 lượt, B giữ tim và 202 lượt. Tải lại trang và mở chi tiết B vẫn thấy đúng kết quả. Khi trở lại dưới dạng khách vãng lai, B có 202 lượt và nút tim chưa bật.

## 1. Tổng hợp các phát hiện

“Không tái hiện” chỉ các lỗi mà phiên bản đồng bộ trước chuỗi sửa đã xử lý. Cột kiểm thử ghi phạm vi hồi quy, không dùng để cộng tổng số ca mới. Các ca E2E chạy HTTP qua NestJS với MySQL thật dành riêng cho kiểm thử.

| Mã | Trạng thái | Commit | Kiểm thử đã thêm hoặc đã dùng để đối chiếu | Ghi chú |
| --- | --- | --- | --- | --- |
| GS-01 | Đã sửa | `fa3b62b` | 5 unit web, 3 E2E | Chỉ gửi trường đã sửa. Sửa tồn có so sánh số cũ, lệch trả 409. |
| GS-02 | Đã sửa | `2549ae1` | 6 unit web, 2 E2E | Khách và quản trị thấy tổng ban đầu, phần đã hủy và COD hiện hành. |
| GS-03 | Không tái hiện | `db3bb1a`, `8130243` | Thêm 2 E2E hủy theo cả hai thứ tự | Đơn con cuối 0 ₫ vẫn đóng giao dịch COD. |
| GS-04 | Không tái hiện | `3d926dd` | Unit API mã sai, hết hạn và thử gỡ mã sai trên web | Sau khi xóa ô nhập vẫn có “Bỏ mã” ở giỏ và checkout. Chưa có test tự động bấm nút. |
| GS-05 | Đã sửa | `4ed4bf3` | 6 unit web, 1 E2E | Đọc đơn cũ của khách, khôi phục địa chỉ và bao bì, báo lại giá. |
| GS-06 | Đã sửa | `675a702` | 3 unit web, 2 E2E | Admin ghi nhận kết quả đối soát VNPAY đến muộn. IPN lặp không mở lại cảnh báo. |
| GS-07 | Đã sửa | `e4639c7` | 3 unit API, 4 unit web, 1 E2E | Chờ 1 giờ kể từ tin tiến triển mới nhất trước khi chuyển mô phỏng. |
| GS-08 | Đã sửa | `a227b60` | 3 unit API và đối chiếu 7 dòng ngày | Cùng khoảng từ 00:00 ngày đầu đến hiện tại theo giờ Việt Nam. |
| GS-09 | Đã sửa | `7cacf72`, `50d8c25` | 9 unit API, 9 unit web và E2E | Ngày hết hạn theo lịch Việt Nam. Ngày cấp được nhập tự do theo quyết định 12/12. Xem mục 6. |
| GS-10 | Đã sửa | `b3d397d` | 5 unit web | Ảnh đang tải hoặc còn lỗi chưa xử lý đều chặn lưu. |
| GS-11 | Đã sửa | `6d4a616` | 1 E2E duyệt song song trên MySQL | Đếm hồ sơ chờ sau khi khóa sản phẩm, chỉ tạo một đánh giá. |
| GS-12 | Đã sửa | `9f9fca2` | 6 unit web | Đọc lại quyền qua `/auth/me` khi mở trang bảo vệ. |
| GS-13 | Đã sửa | `7ff9224` | 3 unit web | Phiên hết hạn về đăng nhập. Khi chưa xác định được quyền vì lỗi mạng hoặc 5xx có thể thử lại. |
| GS-14 | Đã sửa | `b2be2df` | 1 unit API, 2 E2E, gồm chuyển dữ liệu cũ | Ngày sinh hiển thị cho chính chủ và không còn trong nhật ký đăng ký. |
| GS-15 | Đã sửa | `d434eae` | 4 unit web và thử qua trang đăng ký | Giữ đích nội bộ và query khi quay lại đăng nhập. |
| GS-16 | Đã sửa | `f579c1d` | 2 unit web và đối chiếu ví qua API | Làm mới số dư và sổ điểm sau khi dùng hoặc hoàn điểm. |
| GS-17 | Đã sửa | `7385c56`, `cc34432` | 5 unit web với QueryClient thật, gồm 2 ca mới và mở rộng ca lỗi kép. Thử lỗi 503 trên web. | Hoàn tác theo ID và người xem. Giữ nguyên số lượt từ máy chủ và cờ tải lại của danh sách B. |
| COD-01 | Đã sửa | `cf9351e` | 3 unit web, 2 E2E | Giao xong phần còn lại 0 ₫ thì tất toán, không chờ đối soát. |
| DEV-01 | Đã sửa | `6253783` | Sinh Prisma Client, biên dịch và chạy seed trên DB riêng | Sửa quy trình seed và hướng dẫn trong SETUP.md. |
| DEV-02 | Đã sửa | `f8bd2ce` | Typecheck và build frontend | Sinh lại kiểu route, loại kiểu cũ của dev khỏi đầu vào. |
| Giao diện | Đã sửa | `a55e61f` | Trình duyệt ở chiều rộng hẹp và desktop, typecheck, build | Cỡ chữ phụ 18 px, nội dung 20 px, tiêu đề lớn hơn. Điều chỉnh trang chủ, lọc, tim, thanh toán, điều hướng Seller và quản trị. |

### Kiểm chứng riêng GS-17

- Bộ [favorite-toggle.spec.ts](../../frontend/test/unit/favorite-toggle.spec.ts) kiểm tra B lưu trước A lỗi, hai lượt cùng lỗi, cờ tải lại của danh sách chỉ chứa B, tách người xem và phạm vi dữ liệu cần tải lại. Trước `cc34432` có 3/5 ca thất bại với các kiểm tra bổ sung. Sau sửa đạt 5/5.
- Với dữ liệu unit, A ban đầu 5, B ban đầu 12. B trả **14** từ máy chủ. Khi A lỗi phải giữ 14, kể cả khi giá trị dự đoán trên web là 13.
- Trong [hook cập nhật](../../frontend/src/features/shop-product/hooks/use-products.ts), lọc truy vấn trước khi ghi. Nếu trả đối tượng cũ từ hàm cập nhật cho truy vấn khác, TanStack Query vẫn có thể xóa cờ cần tải lại. Sau lỗi, đánh dấu các danh sách và trang chi tiết liên quan bằng `refetchType: 'none'` để tải lại ở lần mở sau, tránh làm đổi thứ tự thẻ giữa thao tác.
- Giao diện thử nghiệm dùng tài khoản khách thứ hai. A là túi đựng rác, **0 → 1 → 0**. B là ba lô vải, **201 → 202 → 202**. Lỗi được tạo ở máy chủ trung gian cục bộ và không được đưa vào mã ứng dụng.

## 2. Kết quả chạy lệnh

| Lệnh từ thư mục gốc | Mức nền | Lần kiểm tra này | Chênh lệch |
| --- | --- | --- | --- |
| `npm run test:unit -w backend -- --runInBand --silent` | 35 bộ, 352 ca | 38/38 bộ, 382/382 ca | +3 bộ, +30 ca |
| `npm run test:e2e:db -w backend` | 6 bộ, 139 ca | 6/6 bộ, 184/184 ca | +45 ca |
| `npm run test -w frontend -- --runInBand` | Chưa có số nền riêng | 12/12 bộ, 61/61 ca | Tách riêng khỏi unit backend |
| `npm run typecheck -w frontend` | Lỗi kiểu route tồn dư | Đạt | `next typegen` và `tsc --noEmit` thành công |
| `npm run build -w frontend` | Không nêu | Đạt, sinh 42/42 trang tĩnh | Next.js cảnh báo quy ước tệp `middleware` đã cũ |
| `git diff --check` | — | Đạt | Không có lỗi khoảng trắng trong phần thay đổi |

Đã chạy toàn bộ các bộ hiện có, gồm các bộ bổ sung so với mốc 35. E2E dùng MySQL 8.4 riêng trên cổng 3308. Kiểm tra web và demo qua API dùng DB tách biệt `gs17_ui_test` trên cổng 3318 với dữ liệu mẫu. Không áp migration lên DB dev hoặc production, không gọi cổng thanh toán hay hãng vận chuyển bên ngoài.

## 3. Migration và dữ liệu cũ

Có 24 migration, tăng 5 so với 19 ở `d27ff96`. Hai migration đầu đã có trên `voyager` trước khi đồng bộ. Ba migration sau đến từ chuỗi sửa trên `main`. Đợt 4 riêng không thêm migration.

| Migration | Nội dung và ảnh hưởng |
| --- | --- |
| [20261213120000_account_vouchers](../../backend/prisma/migrations/20261213120000_account_vouchers/migration.sql) | Tạo mã giới thiệu cho tài khoản cũ, quan hệ giới thiệu, điều kiện, hạn mức và lịch sử dùng voucher. Khôi phục lượt cho đơn cũ còn đối chiếu được mã. Đơn đã hủy ghi `RELEASED`. |
| [20261214090000_promotion_green_score](../../backend/prisma/migrations/20261214090000_promotion_green_score/migration.sql) | Thêm ngưỡng `min_green_score` từ 0 đến 100. Voucher cũ giữ `NULL`, không bắt buộc điểm. |
| [20261215090000_cod_zero_amount_settlement](../../backend/prisma/migrations/20261215090000_cod_zero_amount_settlement/migration.sql) | Với đơn hoàn tất, COD bằng 0 đang chờ đối soát và chưa đối soát, chuyển sang `SUCCEEDED`, đặt `resolved_at` và ghi một sự kiện thành công. Giữ `cod_reconciled_at` trống. |
| [20261215100000_vnpay_late_resolution](../../backend/prisma/migrations/20261215100000_vnpay_late_resolution/migration.sql) | Thêm bốn cột kết quả, ghi chú, giờ và người xử lý, kèm ràng buộc, khóa ngoại và chỉ mục. Bản ghi cũ để trống và không đổi trạng thái thanh toán. |
| [20261216090000_user_date_of_birth](../../backend/prisma/migrations/20261216090000_user_date_of_birth/migration.sql) | Thêm `user.date_of_birth DATE NULL`. Sao chép ngày sinh dạng YYYY-MM-DD từ nhật ký đăng ký, sau đó xóa khóa ngày sinh trong các nhật ký đăng ký người dùng. Tài khoản thiếu dữ liệu giữ `NULL`. |

## 4. Hợp đồng API

Các đường dẫn dưới đây có tiền tố `/api`. Xem [kiểu API](../../frontend/src/shared/types/api.generated.ts) và [controller đơn hàng](../../backend/src/modules/cart-order/orders/orders.controller.ts).

| Endpoint | Thay đổi |
| --- | --- |
| `PATCH /seller/products/:productId` | Thêm `expectedStock?` khi gửi `stock`. Lệch tồn trả 409 và không lưu trường nào. Client cũ bỏ trường này vẫn có thể ghi đè tồn. |
| `GET /orders`, `GET /orders/:id`, `GET /orders/manage`, `GET /orders/manage/:id` | Thêm `payment.amount` dạng chuỗi số. Với COD đây là số còn thu, `grandTotal` giữ tổng gốc. Đơn online theo dõi hoàn tiền riêng. |
| `POST /payments/:orderId/late-vnpay-resolution`, `GET /payments/manage` | Admin gửi `result` là `REFUNDED` hoặc `NOT_CHARGED` và `note` bắt buộc, tối đa 255 ký tự. Trả `lateResolution`, `lateResolutionNote`, `lateResolvedAt`, `lateResolvedBy`. Gửi lại cùng kết quả giữ bản ghi cũ, kết quả khác trả 409. |
| `GET /shipments`, `PATCH /shipments/:subOrderId/status`, `POST /shipments/:subOrderId/dispatch`, `POST /shipments/:subOrderId/fallback-simulation` và chi tiết đơn | Trả thêm `shipment.providerStatusAt` khi có vận đơn. Dùng mốc từ hãng để xét điều kiện chuyển mô phỏng. |
| `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PATCH /users/me` | Thông tin chính chủ trả thêm `dateOfBirth` dạng ngày YYYY-MM-DD hoặc null. Trên hồ sơ trường này chỉ đọc. |
| `POST /products/:id/favorite` | Giữ nguyên `productId`, `isFavorited` và `favoriteCount`. Biến người xem chỉ dùng nội bộ trên web. `retry` của checkout cũng là tham số điều hướng web. |

Các thay đổi đã có trên nhánh trước khi nhập chuỗi sửa, nếu đối chiếu từ `d27ff96`, gồm các nhóm sau.

- Tài khoản có `PATCH /users/:id/status` với `status` và `reason`, `GET /users/me/referrals` và `referralCode?` trong `POST /auth/register`.
- Voucher có `GET /promotions/me`. `POST /promotions` và `PUT /promotions/:id` nhận `eligibility`, `minReferrals`, `perUserLimit` và `minGreenScore`. `POST /checkout/quote` trả thêm `maxGreenScore`, `promotionId` và `promotionMinGreenScore`.
- Tra cứu có `GET /orders/manage` với `search`, `shop`, `status`, `paymentStatus`, `from`, `to` và `GET /orders/manage/:id`. `POST /orders/:id/cancel` nhận `reason`. Khi người bán hủy qua cập nhật trạng thái đơn con, gửi lý do ở `note`.

## 5. Kịch bản nghiệm thu trên trình duyệt

Chuẩn bị các hồ sơ trình duyệt độc lập cho khách, Seller, Staff và Admin để tránh dùng chung cookie. Dùng [tài khoản mẫu](../../SETUP.md), MySQL thử nghiệm, bật `PAYMENT_MOCK_ENABLED` và tắt hai tích hợp ngoài. Ghi số dư, tồn từng shop và báo cáo 7 ngày trước khi bắt đầu. Dùng dữ liệu hoàn toàn mới hoặc tài khoản còn lượt voucher.

### 5.1. Tồn kho và tiền

| Thứ tự | Thao tác | Kết quả cần thấy |
| --- | --- | --- |
| 1 · GS-01 | Seller mở sản phẩm còn 10 ở `/seller/products` và giữ form. Khách đặt 2. Seller chỉ đổi mô tả rồi lưu. | Mô tả mới, tồn 8. Trong Network, payload không gửi `stock`. Nếu chủ động sửa tồn với `expectedStock=10`, nhận 409, tải lại trước khi chỉnh tiếp. Hai lượt sửa khác nhau cùng kỳ vọng 8 chỉ một lượt được ghi. |
| 2 · GS-02 | Khách đặt COD hai shop, tiền hàng và phí lần lượt là 80.000 + 20.000 ₫ và 50.000 + 10.000 ₫. Hủy shop thứ hai trước khi giao. So `/orders`, chi tiết, `/admin/orders` và `/admin/payments`. | Tổng ban đầu 160.000 ₫, hủy 60.000 ₫, còn thu 100.000 ₫. Tải lại vẫn khớp. |
| 3 · GS-03 | Chuẩn bị shop A thu 30.000 + 10.000 ₫ và shop B có cả giá lẫn phí bằng 0. Tạo hai đơn COD mới, hủy A rồi B ở đơn thứ nhất, B rồi A ở đơn thứ hai. | Mỗi đơn tổng và giao dịch đều `CANCELLED`, còn 0 ₫. Lịch sử thanh toán chỉ có một lần chuyển từ `PENDING` sang `CANCELLED`. Kho được trả đúng một lần. |
| 4 · COD-01 | Tạo đơn thứ ba như trên. Hủy A, để Seller và Staff giao phần B bằng 0 ₫. | Đơn hoàn tất, giao dịch `SUCCEEDED`, không có khoản cần thu hoặc chờ đối soát. |

Các shop có sẵn trong dữ liệu mẫu đều thu phí. Cần chuẩn bị shop miễn phí trong DB thử nghiệm trước ca GS-03, có thể dùng dữ liệu tương ứng trong [checkout-flow.e2e-spec.ts](../../backend/test/e2e/checkout-flow.e2e-spec.ts). Giữ tổng ban đầu lớn hơn 0 để bắt đầu ở trạng thái chờ thu.

### 5.2. Demo hai shop từ voucher đến báo cáo

Các số bên dưới đã được đối chiếu qua API cục bộ với dữ liệu mẫu ngày 17/12. Mã đơn thử chỉ dùng để nhận diện lượt chạy. Một lượt tạo mới sẽ có mã khác.

1. **Khách** mở `/account/green-coins`, ghi số dư 1.240 điểm. Lưu địa chỉ A tại TP.HCM. Thêm 2 túi tote cotton hữu cơ của Mộc Living và 2 bánh dầu gội thảo mộc 80 g của EcoLife, mỗi sản phẩm 129.000 ₫. Kho ban đầu 50 và 45.
2. **Khách** ở giỏ rồi checkout thử mã sai và mã hết hạn. Xóa nội dung ô, dùng chuột bấm “Bỏ mã”, chờ báo giá mới và kiểm tra nút tiếp tục. Tại checkout chọn “Nhập địa chỉ khác”, nhập địa chỉ B ở Hà Nội. Hai shop cùng chọn “Giao hàng bằng xe máy điện” và “Túi giao hàng tái sử dụng”. Áp dụng `GREEN50` và 20 điểm. Tổng là 516.000 + 30.000 + 28.000 − 50.000 − 2.000 = **522.000 ₫**. Phát thải 526 g, tiết kiệm 3.006 g CO₂e.
3. **Khách** đặt bằng thanh toán trực tuyến mô phỏng. Ví còn 1.220, kho còn 48 và 43. Chọn “Mô phỏng thất bại” trước khi hết hạn. Đơn thử `GS-4B11DF54` bị hủy, thanh toán thất bại, trả đủ điểm về 1.240, kho về 50 và 45. Kiểm tra khả năng dùng lại voucher.
4. **Khách** bấm “Thanh toán lại”. Đối chiếu địa chỉ B, hai lựa chọn bao bì, vận chuyển, mã, điểm, tổng và CO₂e. Chọn COD cho lần đặt mới. Đơn thử `GS-8BB6E7AD` có Mộc Living 262.000 ₫ và EcoLife 260.000 ₫. Ví còn 1.220. Hủy EcoLife khi đang chuẩn bị, nhập lý do và xác nhận. Khách và Staff thấy còn thu **262.000 ₫**. Ví lên 1.230, kho còn 48 và 45.
5. **Seller Mộc Living** mở `/seller/shipments` và chọn “Sẵn sàng giao và tạo vận đơn”. **Staff** dùng `/admin/shipments` mô phỏng lần lượt đang vận chuyển, đang giao đến bạn, đã giao. Đơn hoàn tất, ví cộng 39 điểm lên **1.269**, giao dịch chờ đối soát. **Admin** đối chiếu chứng từ thử và xác nhận COD 262.000 ₫ ở `/admin/payments`. Giao dịch chuyển `SUCCEEDED`, có thời điểm đối soát.
6. **Staff hoặc Admin** mở `/admin/reports`, chọn “7 ngày qua” và “Xem dạng bảng”. Khi không có hoạt động khác trong kỳ, số đơn tăng 1, số đơn con đã giao tăng 1, doanh thu đã giao tăng 262.000 ₫. Lịch sử hai lần đặt ghi dùng 40 điểm, hoàn 30, phát 39. Số dư ròng tăng 29. Đơn và CO₂e theo ngày đặt giờ Việt Nam, điểm theo ngày phát sinh bút toán.

| Dòng 17/12/2026 | Trước | Sau | Tăng |
| --- | ---: | ---: | ---: |
| Đơn hợp lệ | 2 | 3 | 1 |
| Phát thải | 733 g | 1.064 g | 331 g |
| Tiết kiệm | 1.193 g | 3.084 g | 1.891 g |

Đã cộng cả 7 dòng và đối chiếu với `GET /api/reports/overview?days=7` cho tổng đơn, đơn con, phát thải và tiết kiệm. Khi kiểm tra GS-08 ở biên ngày, đặt một đơn ngay trước 00:00 ngày đầu kỳ và một đơn đúng 00:00 theo giờ Việt Nam. Chỉ đơn thứ hai được tính. Bảng ngày hiển thị số gram để so khớp, thẻ tổng có thể làm tròn theo kg.

### 5.3. Phiên đăng nhập và hồ sơ xanh

| Mã | Thao tác trên môi trường thử | Kết quả cần thấy |
| --- | --- | --- |
| GS-12 | Admin thay vai trò tài khoản mẫu từ Customer thành Staff ở `/admin/users`. Trong phiên cũ của tài khoản đó mở `/admin/dashboard`. Đổi lại thành Customer và truy cập lại. | Lần đầu vào được, lần sau bị chuyển về trang được phép. Không cần đăng xuất. Kiểm tra cả quyền API. |
| GS-13 | Mở mới trang bảo vệ khi `/auth/me` tạm trả 503 hoặc mất mạng. Khôi phục kết nối rồi bấm “Thử lại”. Thử riêng với phiên nhận 401. | 503 cho thử lại tại chỗ. 401 về đăng nhập và giữ đích nội bộ. |
| GS-11 | Seller nộp sản phẩm có hai hồ sơ cuối chờ duyệt. Hai phiên Staff mở cùng sản phẩm trong `/admin/green-moderation`, cùng lúc duyệt minh chứng và tuyên bố cuối. | Hết mục chờ, vòng duyệt kết thúc, chỉ phát sinh một phiên bản đánh giá. |
| GS-10 | Seller chỉnh sản phẩm, bật mạng chậm, thay ảnh cũ và chọn nhiều ảnh mới. Cho một ảnh lỗi, thử lại hoặc bỏ ảnh đó. | Nút Lưu bị khóa trong khi chờ hoặc còn lỗi. Mở lại sau lưu thấy đúng bộ ảnh đã xác nhận. |
| GS-09 | Dùng đồng hồ thử nghiệm tại 00:30, 06:59 và 07:00 giờ Việt Nam. Nhập ngày cấp hôm nay, thử ngày hết hạn hôm nay rồi ngày mai. | Ngày cấp hôm nay được nhận cả ba mốc. Hết hạn hôm nay bị chặn, ngày mai được nhận. |
| GS-14, GS-15 | Từ giỏ hoặc checkout có query đi qua đăng nhập → đăng ký → đăng nhập. Mở hồ sơ chính chủ và kiểm tra nhật ký đăng ký trên DB thử. | Giữ đường dẫn và query. Ngày sinh chỉ đọc trong hồ sơ và không còn ở nhật ký. |
| GS-17 | Mở hai thẻ A, B. Mô phỏng phản hồi lỗi trễ riêng cho `POST /api/products/<A>/favorite`, để B lưu thành công. Tải lại và mở chi tiết B. | A về trạng thái cũ, B giữ tim và số máy chủ trả. Khách khác không kế thừa trạng thái tim cá nhân. |

### Phạm vi thực hiện

Đã dùng trình duyệt kiểm tra trang chủ, lọc chứng nhận, sắp xếp yêu thích, chuyển hướng qua trang đăng ký, GS-17, chi tiết, thêm vào giỏ, gỡ mã sai ở giỏ và checkout, danh sách sản phẩm và vận đơn Seller, tra cứu đơn và báo cáo Staff, thanh toán Admin. Kiểm tra ở các chiều rộng nội dung 300, 372 và 1.012 px trên một số màn hình. Đo được chữ thông báo 18 px sau khi chỉnh.

Luồng đặt, thất bại, đặt lại, hủy, giao và đối soát chạy xuyên suốt qua HTTP với các tài khoản mẫu. Trình duyệt đã xác nhận trạng thái giao, khoản COD và dòng báo cáo tương ứng. Chưa thao tác tay toàn bộ kịch bản ở mọi vai trò và kích thước màn hình. Các ca đồng thời, mốc giờ đặc biệt và sự cố phiên được kiểm tra chủ yếu bằng unit hoặc E2E.

## 6. Việc còn lại

- **VNPAY Sandbox** — Khi có phiên đối tác, xác nhận chữ ký Return và IPN, thông báo lặp, thông báo đến muộn sau hết hạn, kết quả đối soát và thao tác đóng cảnh báo của Admin trên hệ thống thử.
- **Ahamove Staging** — Xác nhận một vận đơn giao tiêu chuẩn từ tạo đơn đến webhook và tra cứu. Ca GS-07 có tin mới lúc 10:55 thì 11:00 còn khóa, sớm nhất 11:55 mới được chuyển mô phỏng nếu không có tiến triển. Tin cũ hoặc lặp không được dời mốc.
- **⚠️ GS-09** — Báo cáo nền yêu cầu chặn ngày cấp tương lai. Quyết định 12/12 trong `7cacf72` cho phép ngày cấp hoặc ngày bắt đầu tự do, `50d8c25` giữ quy tắc này. Cần thống nhất lại tiêu chí nghiệm thu nếu muốn chặn ngày tương lai. Đợt 4 giữ hành vi đã duyệt.
- **⚠️ Theo dõi kỹ thuật** — Lượt E2E cuối có một log Prisma `P2039 / pool is closed` ở tác vụ `PaymentsService.sweepExpired`. Cả hai lượt đều đạt 184/184. Chưa xác định được nguyên nhân và chưa tái hiện ổn định. Kiểm tra thời điểm dừng bộ quét và đóng kết nối khi chạy lại. Next.js cũng cảnh báo cần chuyển quy ước `middleware` sang `proxy` trong một lần bảo trì riêng.
