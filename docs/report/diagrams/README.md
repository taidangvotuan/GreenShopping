# Sơ đồ Green Shopping

Mỗi hình có một tệp nguồn PlantUML (`.puml`) và một ảnh PNG cùng tên. Hai tệp `.iuml` định nghĩa kiểu trình bày chung. Nhấn vào số hình để xem ảnh ở kích thước gốc.

## Use case

Màu xanh biểu thị chức năng đã hoàn thành. Màu vàng biểu thị phạm vi tinh gọn của UC-08 và UC-19. Hai chức năng mời bạn và xét điều kiện voucher thuộc các use case hiện có, nên tổng số vẫn là 22.

| Hình | Nội dung | Nguồn |
|---|---|---|
| [3.1](use-case-3-1.png) | Tổng quan 22 use case | [PlantUML](use-case-3-1.puml) |
| [3.4](use-case-3-4.png) | Theo dõi đơn, hủy một phần hoặc toàn bộ đơn và Green Coins | [PlantUML](use-case-3-4.puml) |
| [3.5](use-case-3-5.png) | Đăng ký có xác thực email, mời bạn bè, quản lý vai trò và trạng thái tài khoản | [PlantUML](use-case-3-5.puml) |
| [3.6](use-case-3-6.png) | Xử lý đơn con của Seller | [PlantUML](use-case-3-6.puml) |
| [3.7](use-case-3-7.png) | Điều kiện voucher, tra cứu đơn và giám sát toàn sàn | [PlantUML](use-case-3-7.puml) |

## Sơ đồ tuần tự

| Hình | Đặc tả | Nguồn |
|---|---|---|
| [3.8](sequence/uc-01.png) | UC-01 · Đăng ký, xác thực email bằng mã và mã mời tùy chọn | [PlantUML](sequence/uc-01.puml) |
| [3.14](sequence/uc-07.png) | UC-07 · Theo dõi và hủy đơn hàng | [PlantUML](sequence/uc-07.puml) |
| [3.19](sequence/uc-12.png) | UC-12 · Xử lý đơn con và vận chuyển | [PlantUML](sequence/uc-12.puml) |
| [3.20](sequence/uc-13.png) | UC-13 · Quản lý tài khoản và quyền | [PlantUML](sequence/uc-13.puml) |
| [3.25](sequence/uc-18.png) | UC-18 · Quản lý và áp dụng voucher | [PlantUML](sequence/uc-18.puml) |
| [3.28](sequence/uc-21.png) | UC-21 · Tra cứu đơn tổng toàn sàn | [PlantUML](sequence/uc-21.puml) |

## Dữ liệu và trạng thái

| Hình | Nội dung | Nguồn |
|---|---|---|
| [3.30](data/domain-model.png) | Mô hình miền | [PlantUML](data/domain-model.puml) |
| [3.31](data/erd.png) | Khóa và quan hệ của 41 bảng nghiệp vụ | [PlantUML](data/erd.puml) |
| [3.32](data/erd-voucher.png) | Tài khoản, ảnh sản phẩm, lời mời và lượt dùng voucher | [PlantUML](data/erd-voucher.puml) |
| [4.40](data/sub-order.png) | Máy trạng thái đơn con | [PlantUML](data/sub-order.puml) |

Xem [đặc tả và quy trình đặt hàng](../SUA_BAO_CAO_CHUONG_1_3.md), [từ điển dữ liệu](../ERD_TU_DIEN_DU_LIEU.md), [kết quả kiểm thử](../CHUONG_4_XAY_DUNG_UNG_DUNG.md) và [Bảng 5.1](../CHUONG_5_KET_LUAN.md).

## Xuất lại hình

Từ thư mục này, dùng Java và PlantUML 1.2025.4 với phông Arial. Thay đường dẫn tới tệp JAR theo máy đang dùng. Khi cập nhật lược đồ, chạy `node backend/scripts/generate-data-dictionary.mjs` từ thư mục gốc rồi đối chiếu các hình trong `data/` với từ điển vừa sinh.

```sh
java "-DPLANTUML_LIMIT_SIZE=8500" -jar /path/to/plantuml.jar -charset UTF-8 -tpng -nometadata "*.puml" "sequence/*.puml" "data/*.puml"
```
