# Chương 5. KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

> Bản đối chiếu ngày 26/12/2026 trên nhánh `fix/review-2026-12-21`. Phạm vi từng chức năng theo Bảng 5.1.

## 5.1. Kết quả đạt được

### 5.1.1. Về tài liệu

- Đồ án mô tả 22 use case cho 5 tác nhân gồm Guest, Customer, Seller, Staff và Admin. UC-01 và UC-18 bao gồm
  chức năng nhập mã mời, mời bạn bè và kiểm tra điều kiện voucher theo tài khoản. UC-01 yêu cầu xác thực email bằng mã.
- Mô hình dữ liệu gồm 41 bảng thuộc 7 miền. ERD và từ điển dữ liệu mô tả các bảng trong schema Prisma, gồm cả
  `product_image_file`, `referral`, `promotion_redemption`, `notification_state` và `pending_registration`.
- Máy trạng thái đơn con 8 trạng thái và quy tắc tổng hợp trạng thái đơn tổng được mô tả và kiểm thử.

### 5.1.2. Về kỹ thuật

Bảng 5.1. Mức độ hoàn thành các use case

Mức “Tinh gọn” chỉ các chức năng đã hoạt động với phạm vi hẹp hơn đặc tả ban đầu.

| UC | Tên | Mức | Ghi chú |
|---|---|---|---|
| UC-01 | Đăng ký tài khoản | Hoàn thành | Xác thực email bằng mã 6 số trước khi tạo tài khoản. Cấp vai trò CUSTOMER và mã mời riêng. Khách có thể nhập mã mời hoặc mở liên kết mời. Lời mời được tính khi người được mời nhận đơn con đầu tiên. |
| UC-02 | Đăng nhập, đăng xuất | Hoàn thành | JWT + thu hồi token khi đăng xuất, giới hạn tần suất |
| UC-03 | Quản lý tài khoản cá nhân | Hoàn thành | Họ tên, đổi mật khẩu, sổ địa chỉ; chưa có quên mật khẩu |
| UC-04 | Tìm kiếm, xem sản phẩm xanh | Hoàn thành | Lọc nhiều danh mục/shop/chứng nhận, Green Score theo tiêu chí |
| UC-05 | Giỏ hàng và ưu đãi | Hoàn thành | Giỏ đa shop, voucher, dùng Green Coins |
| UC-06 | Đặt hàng và thanh toán | Hoàn thành | COD, MOCK, VNPAY Sandbox; chọn giao xanh, bao bì; CO2e từng đơn con; quay về từ VNPAY hiện ngay trang kết quả của đơn |
| UC-07 | Theo dõi và hủy đơn | Hoàn thành | Khách có thể hủy một đơn con còn PROCESSING hoặc hủy toàn bộ khi mọi đơn con còn PROCESSING. Hệ thống chỉ hoàn lượt voucher khi hủy hết. Khách tìm đơn theo mã đơn, sản phẩm, shop hoặc mã vận đơn. |
| UC-08 | Green Coins | Tinh gọn | Dùng điểm khi thanh toán, cộng khi giao thành công, sổ cái, quy tắc có phiên bản, chuông báo khi được cộng hoặc hoàn điểm; chưa đổi điểm lấy voucher |
| UC-09 | Kiểm duyệt thông tin xanh | Hoàn thành | Duyệt từng minh chứng, Green Score có phiên bản, hết hạn tự động; người bán nhận thông báo kết quả duyệt kèm lý do |
| UC-10 | Quản lý danh mục | Hoàn thành | 2 cấp |
| UC-11 | Sản phẩm và hồ sơ xanh | Hoàn thành | Minh chứng PDF/ảnh theo tiêu chí, Green Score dự kiến; chuông báo chứng nhận, minh chứng sắp hết hạn hoặc đã hết hạn |
| UC-12 | Xử lý đơn con, vận chuyển mô phỏng | Hoàn thành | Seller có thể hủy đơn con của shop khi còn PROCESSING và phải nêu lý do. Staff hoặc Admin xử lý giao thất bại, tối đa hai lần. Khi hủy, hệ thống hoàn kho, hoàn điểm và điều chỉnh COD hoặc tạo yêu cầu hoàn tiền. Tiến độ giao hàng tìm được theo mã đơn, người nhận, sản phẩm, shop và mã vận đơn. |
| UC-13 | Quản lý tài khoản và quyền | Hoàn thành | Staff và Admin tra cứu tài khoản. Chỉ Admin được đổi vai trò hoặc trạng thái. Khi khóa hoặc mở khóa, Admin phải nhập lý do. Hệ thống ghi nhật ký kiểm toán cho mỗi thay đổi. |
| UC-14 | Báo cáo và giám sát | Hoàn thành | 6 chỉ số + biểu đồ CO2e theo ngày, 7–90 ngày |
| UC-15 | Quản lý Shop | Hoàn thành | Đăng ký, duyệt hồ sơ, tỉnh gửi hàng |
| UC-16 | Tách và tổng hợp trạng thái đơn | Hoàn thành | Một transaction, chống đặt trùng, rollup bỏ qua đơn con hủy |
| UC-17 | Vận chuyển (mô phỏng) | Hoàn thành | Thêm adapter Ahamove Staging (thử nghiệm): tự đồng bộ trạng thái vận đơn, tạo lại vận đơn bị hủy trước khi lấy hàng tối đa 3 lần, hết lượt thì chuyển giao mô phỏng |
| UC-18 | Chương trình ưu đãi | Hoàn thành | Voucher giảm theo số tiền hoặc tỷ lệ, có thời hạn, giá trị đơn tối thiểu và giới hạn lượt theo tài khoản. Có thể yêu cầu khách mới, số bạn đã mời thành công hoặc Green Score tối thiểu. |
| UC-19 | Thanh toán và hoàn tiền | Tinh gọn | Đối soát COD, hoàn tiền theo đơn con do Admin xác nhận (demo, không gọi API hoàn tiền của cổng) |
| UC-20 | Chứng nhận và tiêu chí xanh | Hoàn thành | Tiêu chí có trọng số theo phiên bản |
| UC-21 | Giám sát đơn hàng | Hoàn thành | Admin và Staff tra cứu đơn tổng toàn sàn theo mã đơn hoặc số điện thoại người nhận, lọc theo shop, trạng thái đơn, trạng thái thanh toán và khoảng ngày đặt. Trang chi tiết chỉ cho phép xem. |
| UC-22 | Gỡ và khôi phục sản phẩm | Hoàn thành | Bắt buộc lý do, nhật ký kiểm toán |

Trong 22 use case, **20 đã hoàn thành và 2 triển khai ở mức tinh gọn**. Chuông thông báo theo vai trò và ô tìm kiếm ở các trang
danh sách hỗ trợ các use case trên, không tạo use case mới.

Với UC-13, thay đổi quyền và trạng thái có hiệu lực từ yêu cầu tiếp theo, kể cả khi người dùng đang đăng nhập.
Hệ thống ngăn Admin tự khóa hoặc tự đổi vai trò và bảo đảm luôn còn một Admin hoạt động.
Việc chỉnh sửa ma trận quyền trên giao diện nằm ngoài phạm vi đồ án.

Bảng 5.2. Số liệu đo được

| Chỉ số | Giá trị |
|---|---|
| Bảng CSDL / migration | 41 bảng / 27 migration |
| REST API | 117 endpoint nghiệp vụ và 1 endpoint kiểm tra dịch vụ. Swagger tại `/api/docs` |
| Màn hình frontend | 48 trang gồm 20 trang mua sắm, 2 trang xác thực, 9 trang người bán và 17 trang quản trị |
| Kiểm thử tự động (ngày 26/12/2026) | 687 ca đều đạt, gồm 420 ca kiểm thử đơn vị backend (42 bộ), 202 ca E2E (6 bộ, trên MySQL test riêng) và 65 ca kiểm thử frontend (14 bộ) |
| Độ bao phủ backend (không tính mã sinh tự động) | Kiểm thử đơn vị bao phủ 49,69% câu lệnh và 43,93% nhánh. E2E bao phủ 89,21% câu lệnh và 72,43% nhánh (Bảng 4.4). |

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
- **Green Coins** dùng trực tiếp khi thanh toán. Hệ thống chưa hỗ trợ đổi điểm lấy voucher.
- **Voucher** chưa có trạng thái bản nháp.
- **Email** chỉ dùng cho mã xác thực đăng ký, gửi trực tiếp trong lúc xử lý yêu cầu qua một tài khoản SMTP. Hệ thống chưa có
  hàng đợi gửi lại khi máy chủ email lỗi (người dùng tự bấm gửi lại), và phụ thuộc hạn mức gửi của tài khoản đó.
- **Chuông thông báo** chỉ hiển thị trong ứng dụng, chưa gửi email hay thông báo đẩy. Nội dung dựng từ dữ liệu lịch sử
  30 ngày gần nhất, tối đa 20 tin. Kết quả duyệt chỉ lưu trên chính dòng hồ sơ, nên khi người bán sửa tuyên bố đang được
  yêu cầu bổ sung hoặc xóa minh chứng, tin duyệt trước đó không còn.
- Hệ thống chưa hỗ trợ hóa đơn (Invoice), cấu hình cổng thanh toán trong CSDL (PaymentGateway), quên mật khẩu,
  refresh token và cookie HttpOnly. Token lưu phía client có thời hạn 30 phút.
- Admin có thể xem bao bì và hệ số CO2e. Nhóm phát triển vẫn phải cập nhật dữ liệu cấu hình và phiên bản hệ số khi các giá trị này thay đổi.

## 5.3. Hướng phát triển

1. **Hàng đợi và tác vụ nền**: dùng BullMQ trên Redis cho webhook thanh toán/vận chuyển, gửi thông báo qua email hoặc thông báo đẩy, tác vụ định kỳ
   (hết hạn chứng nhận, hết hạn thanh toán, đồng bộ trạng thái Ahamove) có thử lại và giám sát — thay cho bộ hẹn giờ trong tiến trình hiện tại.
2. **Đổi Green Coins lấy voucher** để khách hàng có thêm cách sử dụng điểm tích lũy.
3. **Hóa đơn điện tử** và hoàn tiền tự động qua API hoàn tiền của cổng thanh toán.
4. **Đối soát chứng nhận qua API cơ quan cấp**; **OCR** hỗ trợ đọc minh chứng PDF/ảnh.
5. **Carbon chính xác hơn**: khoảng cách thật qua API bản đồ, bộ hệ số chính thức lưu trong CSDL theo phiên bản
  (CarbonRuleVersion), tính cả chặng trung chuyển.
6. **Thu hồi bao bì rỗng (reverse logistics)** cho túi giao hàng tái sử dụng, thưởng Green Coins khi trả bao bì.
7. **Bảo mật**: refresh token + HttpOnly cookie + CSRF, khóa tài khoản khi đăng nhập sai nhiều lần, quên mật khẩu qua
  email (dùng lại kênh gửi mã xác thực đăng ký).
