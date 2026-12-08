# Chương 5. KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

> Bản nháp để chép vào Word (thay các đề mục mẫu). Số liệu đo ngày 08/12/2026; cập nhật lại nếu mã nguồn đổi sau đó.

## 5.1. Kết quả đạt được

### 5.1.1. Về tài liệu

- Phân tích 22 Use Case cho 4 tác nhân (Guest, Customer, Seller, Staff/Admin) kèm đặc tả và sơ đồ hoạt động; quy trình
  nghiệp vụ cốt lõi (kiểm duyệt xanh, mua sắm, tách đơn, vận chuyển, tích điểm) mô tả theo bảng bước – tác nhân.
- Mô hình dữ liệu 36 bảng chia 7 miền, ERD và từ điển dữ liệu sinh trực tiếp từ schema Prisma nên khớp mã nguồn; ghi
  rõ các bảng của bản phân tích ban đầu đã gộp hoặc chuyển sang hướng phát triển.
- Máy trạng thái đơn con 8 trạng thái và quy tắc tổng hợp trạng thái đơn tổng được mô tả và kiểm thử.

### 5.1.2. Về kỹ thuật

Bảng 5.1. Mức hoàn thành theo Use Case (Hoàn thành / Tinh gọn = chạy thật nhưng thu hẹp so với đặc tả ban đầu /
Chưa triển khai)

| UC | Tên | Mức | Ghi chú |
|---|---|---|---|
| UC-01 | Đăng ký tài khoản | Hoàn thành | Chỉ cấp vai trò CUSTOMER, mật khẩu bcrypt cost 12 |
| UC-02 | Đăng nhập, đăng xuất | Hoàn thành | JWT + thu hồi token khi đăng xuất, giới hạn tần suất |
| UC-03 | Quản lý tài khoản cá nhân | Hoàn thành | Họ tên, đổi mật khẩu, sổ địa chỉ; không có quên mật khẩu (cần kênh khôi phục thật) |
| UC-04 | Tìm kiếm, xem sản phẩm xanh | Hoàn thành | Lọc nhiều danh mục/shop/chứng nhận, Green Score theo tiêu chí |
| UC-05 | Giỏ hàng và ưu đãi | Hoàn thành | Giỏ đa shop, voucher, dùng Green Coins |
| UC-06 | Đặt hàng và thanh toán | Hoàn thành | COD, MOCK, VNPAY Sandbox; chọn giao xanh, bao bì; CO2e từng đơn con |
| UC-07 | Theo dõi và hủy đơn | Hoàn thành | Hủy theo từng đơn con khi còn PROCESSING |
| UC-08 | Green Coins | Tinh gọn | Dùng điểm khi thanh toán, cộng khi giao thành công, sổ cái, quy tắc có phiên bản; chưa đổi điểm lấy voucher |
| UC-09 | Kiểm duyệt thông tin xanh | Hoàn thành | Duyệt từng minh chứng, Green Score có phiên bản, hết hạn tự động |
| UC-10 | Quản lý danh mục | Hoàn thành | 2 cấp |
| UC-11 | Sản phẩm và hồ sơ xanh | Hoàn thành | Minh chứng PDF/ảnh theo tiêu chí, Green Score dự kiến |
| UC-12 | Xử lý đơn con, vận chuyển mô phỏng | Hoàn thành | Tối đa 2 lần giao thất bại, hủy và hoàn hàng về shop |
| UC-13 | Quản lý tài khoản và quyền | Tinh gọn | Danh sách, tìm kiếm, đặt vai trò (audit log); chưa khóa/mở tài khoản, chưa sửa ma trận quyền trên giao diện |
| UC-14 | Báo cáo và giám sát | Hoàn thành | 6 chỉ số + biểu đồ CO2e theo ngày, 7–90 ngày |
| UC-15 | Quản lý Shop | Hoàn thành | Đăng ký, duyệt hồ sơ, tỉnh gửi hàng |
| UC-16 | Tách và tổng hợp trạng thái đơn | Hoàn thành | Một transaction, chống đặt trùng, rollup bỏ qua đơn con hủy |
| UC-17 | Vận chuyển (mô phỏng) | Hoàn thành | Thêm adapter Ahamove Staging (thử nghiệm) |
| UC-18 | Chương trình ưu đãi | Tinh gọn | Voucher FIXED/PERCENT, thời hạn, tiền hàng tối thiểu; chưa giới hạn lượt, chưa điều kiện xanh |
| UC-19 | Thanh toán và hoàn tiền | Tinh gọn | Đối soát COD, hoàn tiền theo đơn con do Admin xác nhận (demo, không gọi API hoàn tiền của cổng) |
| UC-20 | Chứng nhận và tiêu chí xanh | Hoàn thành | Tiêu chí có trọng số theo phiên bản |
| UC-21 | Giám sát đơn hàng | Tinh gọn | Theo dõi qua màn tiến độ giao hàng và thanh toán; chưa có màn tra cứu đơn tổng riêng |
| UC-22 | Gỡ và khôi phục sản phẩm | Hoàn thành | Bắt buộc lý do, nhật ký kiểm toán |

Tổng: **16 Hoàn thành, 6 Tinh gọn, 0 Chưa triển khai**.

Bảng 5.2. Số liệu đo được

| Chỉ số | Giá trị |
|---|---|
| Bảng CSDL / migration | 36 bảng / 18 migration |
| REST API | 105 endpoint nghiệp vụ (+1 health), tài liệu Swagger `/api/docs` |
| Màn hình frontend | 45 trang (Storefront, Người bán, Quản trị); không còn trang 404 |
| Kiểm thử tự động | 476 ca: unit 344 (35 bộ), E2E 132 (6 bộ, trên MySQL test riêng) — tất cả đạt |
| Độ bao phủ backend (không tính mã sinh tự động) | Unit: 47,0% câu lệnh, 40,8% nhánh; E2E: 87,5% câu lệnh, 69,4% nhánh |

Điểm nổi bật: (1) chống greenwashing bằng minh chứng được duyệt, Green Score có phiên bản, có hạn và tự hết hạn;
(2) người mua thấy CO2e của từng lựa chọn giao hàng/bao bì với công thức và hệ số công khai; (3) Green Coins ghi qua sổ cái
idempotent, cộng cùng transaction với trạng thái giao hàng; (4) tách đơn đa người bán trong một transaction, máy trạng
thái tường minh.

## 5.2. Hạn chế

- **Carbon Footprint là ước lượng tham khảo**: hệ số xe máy xăng lấy theo bộ hệ số của Vương quốc Anh, hệ số lưới điện
  Việt Nam là ước tính năm 2024, hệ số bao bì là giá trị minh họa; quãng đường ước lượng theo vùng (20/150/1.000 km),
  chưa tính chặng trung chuyển và tải trọng thực (`HE_SO_CARBON.md`).
- **Kiểm duyệt xanh thủ công**: Staff chấm điểm trên minh chứng đính kèm theo tiêu chí công khai; chưa đối soát tự động
  với cơ quan cấp chứng nhận.
- **Thanh toán và vận chuyển mặc định mô phỏng**; adapter VNPAY Sandbox và Ahamove Staging chỉ dùng để thử nghiệm, không
  xử lý tiền thật. Hoàn tiền do Admin xác nhận thủ công.
- **Green Coins** chỉ dùng trực tiếp khi thanh toán; chưa đổi điểm lấy voucher (bảng PromotionRedemption của bản phân tích
  không triển khai).
- **Voucher tối giản**: chưa có trạng thái nháp/tạm dừng, giới hạn lượt dùng, điều kiện xanh.
- **Chưa triển khai**: hóa đơn (Invoice), cấu hình cổng thanh toán trong CSDL (PaymentGateway), quên mật khẩu, khóa tài
  khoản, refresh token/HttpOnly cookie (token lưu phía client, hạn 30 phút).
- Bao bì là danh sách cấu hình nạp sẵn, chưa có màn hình quản trị bao bì; hệ số carbon đổi bằng mã nguồn + tăng phiên bản.

## 5.3. Hướng phát triển

1. **Hàng đợi và tác vụ nền**: dùng BullMQ trên Redis cho webhook thanh toán/vận chuyển, gửi thông báo, tác vụ định kỳ
   (hết hạn chứng nhận, hết hạn thanh toán) có thử lại và giám sát — thay cho bộ hẹn giờ trong tiến trình hiện tại.
2. **Đổi Green Coins lấy voucher** (PromotionRedemption), voucher có giới hạn lượt và điều kiện xanh.
3. **Hóa đơn điện tử** và hoàn tiền tự động qua API hoàn tiền của cổng thanh toán.
4. **Đối soát chứng nhận qua API cơ quan cấp**; **OCR** hỗ trợ đọc minh chứng PDF/ảnh.
5. **Carbon chính xác hơn**: khoảng cách thật qua API bản đồ, bộ hệ số chính thức lưu trong CSDL theo phiên bản
  (CarbonRuleVersion), tính cả chặng trung chuyển.
6. **Thu hồi bao bì rỗng (reverse logistics)** cho túi giao hàng tái sử dụng, thưởng Green Coins khi trả bao bì.
7. **Bảo mật**: refresh token + HttpOnly cookie + CSRF, khóa tài khoản khi đăng nhập sai nhiều lần, quên mật khẩu qua
  email.
