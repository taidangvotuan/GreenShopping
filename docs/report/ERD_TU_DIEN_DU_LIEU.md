# Phụ lục mục 3.4 — ERD và từ điển dữ liệu sinh từ schema Prisma

> Chạy `node backend/scripts/generate-data-dictionary.mjs` để cập nhật từ `backend/prisma/schema/*.prisma`.
> Mô tả lấy từ chú thích `///` và phần giải thích nghiệp vụ trong chương trình sinh tài liệu.

Cơ sở dữ liệu MySQL có **41 bảng**, **358 cột** và **63 khóa ngoại** thuộc 7 miền nghiệp vụ.
Bảng quản lý migration của Prisma được loại khỏi thống kê. Khóa ngoại nối hai miền xuất hiện trên cả hai sơ đồ và chỉ được đếm một lần.

Trong sơ đồ, PK là khóa chính, FK là khóa ngoại và UK là khóa duy nhất. Nhãn trên mỗi đường nối là tên cột khóa ngoại.
Các khóa ghép và chỉ mục được liệt kê dưới bảng tương ứng.

| Miền | Bảng |
|---|---|
| Tài khoản & phân quyền | `user`, `pending_registration`, `notification_state`, `revoked_token`, `role`, `user_role`, `permission`, `role_permission`, `address`, `audit_log` |
| Shop, sản phẩm & kiểm duyệt xanh | `shop`, `category`, `product`, `product_image`, `product_image_file`, `certification`, `product_certification`, `product_favorite`, `green_criterion`, `product_green_evidence`, `green_claim`, `green_evaluation`, `green_evaluation_detail` |
| Giỏ hàng, đơn hàng & bao bì | `cart`, `cart_item`, `master_order`, `sub_order`, `packaging_option`, `order_item` |
| Thanh toán & hoàn tiền | `payment`, `refund`, `payment_event` |
| Vận chuyển & Carbon | `shipment`, `carbon_metric`, `order_status_event` |
| Green Coins | `green_point_account`, `green_point_rule`, `green_point_transaction` |
| Khuyến mãi | `promotion`, `referral`, `promotion_redemption` |

## 1. Tài khoản & phân quyền

```mermaid
erDiagram
  user {
    CHAR_36 user_id PK
    VARCHAR_150 full_name
    VARCHAR_255 email UK
    CHAR_12 referral_code UK
    VARCHAR_255 password_hash
    VARCHAR_20 phone UK
    DATE date_of_birth
    VARCHAR_30 status
    TIMESTAMP_0 created_at
    TIMESTAMP_0 updated_at
  }
  pending_registration {
    CHAR_36 pending_registration_id PK
    VARCHAR_255 email
    VARCHAR_20 phone
    VARCHAR_150 full_name
    DATE date_of_birth
    VARCHAR_255 address_line
    VARCHAR_255 password_hash
    CHAR_36 inviter_id FK
    CHAR_64 code_hash
    DATETIME_3 code_sent_at
    INT send_count
    INT failed_attempts
    DATETIME_3 created_at
  }
  notification_state {
    CHAR_36 user_id PK, FK
    TIMESTAMP_3 seen_at
  }
  revoked_token {
    CHAR_36 jti PK
    CHAR_36 user_id FK
    TIMESTAMP_0 expires_at
    TIMESTAMP_0 revoked_at
  }
  role {
    CHAR_36 role_id PK
    VARCHAR_30 name UK
    TEXT description
  }
  user_role {
    CHAR_36 user_id PK, FK
    CHAR_36 role_id PK, FK
    TIMESTAMP_0 assigned_at
  }
  permission {
    CHAR_36 permission_id PK
    VARCHAR_100 permission_code UK
    VARCHAR_150 name
    VARCHAR_80 resource
    VARCHAR_40 action
    TEXT description
    TIMESTAMP_0 created_at
  }
  role_permission {
    CHAR_36 role_id PK, FK
    CHAR_36 permission_id PK, FK
    TIMESTAMP_0 assigned_at
  }
  address {
    CHAR_36 address_id PK
    CHAR_36 user_id FK
    VARCHAR_150 recipient_name
    VARCHAR_20 phone
    VARCHAR_100 province
    VARCHAR_100 ward
    VARCHAR_255 address_line
    BOOLEAN is_default
  }
  audit_log {
    CHAR_36 audit_log_id PK
    CHAR_36 actor_user_id FK
    VARCHAR_100 action
    VARCHAR_100 entity_type
    CHAR_36 entity_id
    JSON old_value
    JSON new_value
    TEXT note
    TIMESTAMP_0 created_at
  }
  user |o--o{ pending_registration : "inviter_id"
  user ||--o| notification_state : "user_id"
  user ||--o{ revoked_token : "user_id"
  user ||--o{ user_role : "user_id"
  role ||--o{ user_role : "role_id"
  role ||--o{ role_permission : "role_id"
  permission ||--o{ role_permission : "permission_id"
  user ||--o{ address : "user_id"
  user |o--o{ audit_log : "actor_user_id"
  user ||--o| cart : "user_id"
  user ||--o{ master_order : "user_id"
  user ||--o| green_point_account : "user_id"
  user |o--o{ green_point_rule : "updated_by"
  user |o--o{ payment : "late_resolved_by"
  user |o--o{ refund : "requested_by"
  user |o--o{ refund : "processed_by"
  user ||--o{ referral : "inviter_id"
  user ||--o| referral : "invitee_id"
  user ||--o{ promotion_redemption : "user_id"
  user |o--o{ order_status_event : "actor_user_id"
  user ||--o{ shop : "owner_user_id"
  user ||--o{ product_image_file : "uploaded_by"
  user |o--o{ product_certification : "verified_by"
  user ||--o{ product_favorite : "user_id"
  user |o--o{ green_criterion : "updated_by"
  user |o--o{ product_green_evidence : "reviewed_by"
  user ||--o{ green_claim : "submitted_by"
  user |o--o{ green_claim : "reviewed_by"
  user |o--o{ green_evaluation : "evaluated_by"
```

### Bảng `user` (model User)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `user_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `full_name` | VARCHAR(150) | NOT NULL |  |
| `email` | VARCHAR(255) | UNIQUE, NOT NULL |  |
| `referral_code` | CHAR(12) | UNIQUE, NOT NULL, DEFAULT (hex(random_bytes(6))) | Mã mời riêng gồm 12 ký tự thập lục phân. Khi thêm cột, hệ thống sinh mã cả cho tài khoản cũ. |
| `password_hash` | VARCHAR(255) | NOT NULL |  |
| `phone` | VARCHAR(20) | UNIQUE, NULL |  |
| `date_of_birth` | DATE | NULL |  |
| `status` | VARCHAR(30) | NOT NULL, DEFAULT "ACTIVE" |  |
| `created_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `updated_at` | TIMESTAMP(0) | NULL, tự cập nhật khi sửa |  |

### Bảng `pending_registration` (model PendingRegistration)

Đăng ký chờ xác thực email: chỉ khi nhập đúng mã gửi tới email mới tạo `user` rồi xóa dòng này, nên email / SĐT chưa xác thực không bị giữ chỗ. Mỗi lần gửi form là một dòng riêng (mã chỉ khớp đúng lần đăng ký đó); quá 1 giờ thì dọn.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `pending_registration_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) | Mã lần đăng ký. Trình duyệt gửi kèm khi xác thực hoặc gửi lại mã. |
| `email` | VARCHAR(255) | NOT NULL | Địa chỉ nhận mã. Không đặt UNIQUE vì đăng ký chưa xác thực không giữ chỗ email. |
| `phone` | VARCHAR(20) | NOT NULL | Số điện thoại đã chuẩn hóa. Không đặt UNIQUE vì đăng ký chưa xác thực không giữ chỗ số điện thoại. |
| `full_name` | VARCHAR(150) | NOT NULL |  |
| `date_of_birth` | DATE | NOT NULL |  |
| `address_line` | VARCHAR(255) | NOT NULL |  |
| `password_hash` | VARCHAR(255) | NOT NULL | Hash bcrypt, chép sang `user` khi xác thực xong. |
| `inviter_id` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL | Chủ mã mời, nếu người đăng ký nhập mã hợp lệ. |
| `code_hash` | CHAR(64) | NOT NULL | HMAC-SHA256 của mã 6 số gắn với lần đăng ký này. Không lưu mã gốc. |
| `code_sent_at` | DATETIME(3) | NOT NULL | Lần gửi mã gần nhất. Mã có hiệu lực 10 phút, gửi lại sau 60 giây. |
| `send_count` | INT | NOT NULL, DEFAULT 1 | Số email đã gửi cho lần đăng ký này. Tổng theo địa chỉ email không quá 5 trong 1 giờ. |
| `failed_attempts` | INT | NOT NULL, DEFAULT 0 | Số lượt đã nhập với mã hiện tại, tối đa 5. Gửi mã mới thì tính lại từ 0. |
| `created_at` | DATETIME(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP | Thời điểm gửi form. Sau 1 giờ, đăng ký chờ hết hiệu lực và được dọn. |

- `INDEX(email)`
- `INDEX(created_at)`
- `INDEX(inviter_id)`

### Bảng `notification_state` (model NotificationState)

Chuông thông báo: nội dung được dựng từ lịch sử thanh toán, giao hàng, hoàn tiền, khuyến mãi, Green Coins và kết quả duyệt hồ sơ xanh (không lưu bản sao); bảng này chỉ giữ mốc người dùng đã xem đến đâu. Chưa có dòng nào = chưa xem lần nào.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `user_id` | CHAR(36) | PK, FK → user(user_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL | Tài khoản sở hữu mốc đã xem. Mỗi tài khoản có tối đa một dòng. |
| `seen_at` | TIMESTAMP(3) | NOT NULL | Thời điểm của tin mới nhất người dùng đã xem. Tin có thời điểm sau mốc này là tin chưa đọc. |

### Bảng `revoked_token` (model RevokedToken)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `jti` | CHAR(36) | PK, NOT NULL |  |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `expires_at` | TIMESTAMP(0) | NOT NULL |  |
| `revoked_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `INDEX(user_id)`
- `INDEX(expires_at)`

### Bảng `role` (model Role)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `role_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `name` | VARCHAR(30) | UNIQUE, NOT NULL |  |
| `description` | TEXT | NULL |  |

### Bảng `user_role` (model UserRole)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `user_id` | CHAR(36) | PK, FK → user(user_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `role_id` | CHAR(36) | PK, FK → role(role_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `assigned_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `PK(user_id, role_id)`
- `INDEX(role_id)`

### Bảng `permission` (model Permission)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `permission_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `permission_code` | VARCHAR(100) | UNIQUE, NOT NULL |  |
| `name` | VARCHAR(150) | NOT NULL |  |
| `resource` | VARCHAR(80) | NOT NULL |  |
| `action` | VARCHAR(40) | NOT NULL |  |
| `description` | TEXT | NULL |  |
| `created_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

### Bảng `role_permission` (model RolePermission)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `role_id` | CHAR(36) | PK, FK → role(role_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `permission_id` | CHAR(36) | PK, FK → permission(permission_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `assigned_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `PK(role_id, permission_id)`
- `INDEX(permission_id)`

### Bảng `address` (model Address)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `address_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `recipient_name` | VARCHAR(150) | NOT NULL |  |
| `phone` | VARCHAR(20) | NOT NULL |  |
| `province` | VARCHAR(100) | NOT NULL |  |
| `ward` | VARCHAR(100) | NOT NULL |  |
| `address_line` | VARCHAR(255) | NOT NULL |  |
| `is_default` | BOOLEAN | NOT NULL, DEFAULT false |  |

- `INDEX(user_id)`

### Bảng `audit_log` (model AuditLog)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `audit_log_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `actor_user_id` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |
| `action` | VARCHAR(100) | NOT NULL |  |
| `entity_type` | VARCHAR(100) | NOT NULL |  |
| `entity_id` | CHAR(36) | NOT NULL |  |
| `old_value` | JSON | NULL |  |
| `new_value` | JSON | NULL |  |
| `note` | TEXT | NULL |  |
| `created_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `INDEX(actor_user_id)`
- `INDEX(entity_type, entity_id)`

## 2. Shop, sản phẩm & kiểm duyệt xanh

```mermaid
erDiagram
  shop {
    CHAR_36 shop_id PK
    CHAR_36 owner_user_id FK
    VARCHAR_150 name
    VARCHAR_220 slug UK
    TEXT description
    TEXT logo_url
    VARCHAR_7 brand_color
    ENUM status
    DECIMAL_3_2 rating
    TIMESTAMP_0 verified_at
    TEXT rejection_reason
    TEXT review_note
    DECIMAL_12_0 shipping_fee
    VARCHAR_100 province
    TIMESTAMP_0 created_at
  }
  category {
    CHAR_36 category_id PK
    CHAR_36 parent_id FK
    VARCHAR_150 name
    VARCHAR_180 slug UK
    ENUM status
  }
  product {
    CHAR_36 product_id PK
    CHAR_36 shop_id FK
    CHAR_36 category_id FK
    VARCHAR_150 name
    TEXT description
    DECIMAL_12_0 price
    INT stock
    INT_UNSIGNED weight_grams
    ENUM status
    DECIMAL_5_2 green_score
    ENUM green_evaluation_status
    TEXT suspended_reason
    INT favorite_count
    TIMESTAMP_0 created_at
  }
  product_image {
    CHAR_36 image_id PK
    CHAR_36 product_id FK
    VARCHAR_500 image_url
    INT sort_order
  }
  product_image_file {
    CHAR_36 image_file_id PK
    CHAR_36 uploaded_by FK
    VARCHAR_20 mime
    INT byte_size
    MEDIUMBLOB data
    TIMESTAMP_0 created_at
  }
  certification {
    CHAR_36 certification_id PK
    VARCHAR_150 name UK
    VARCHAR_200 issuer
    VARCHAR_100 standard_code UK
    TEXT description
    BOOLEAN is_active
  }
  product_certification {
    CHAR_36 product_certification_id PK
    CHAR_36 product_id FK
    CHAR_36 certification_id FK
    VARCHAR_150 certificate_number
    DATE issued_at
    DATE expires_at
    TEXT document_url
    LONGBLOB document_pdf
    ENUM verification_status
    CHAR_36 verified_by FK
    TIMESTAMP_0 verified_at
    TIMESTAMP_0 submitted_at
    INT version_no
    BOOLEAN current_version
    TEXT review_note
  }
  product_favorite {
    CHAR_36 user_id PK, FK
    CHAR_36 product_id PK, FK
    TIMESTAMP_0 created_at
  }
  green_criterion {
    CHAR_36 criterion_id PK
    VARCHAR_50 code
    VARCHAR_150 name
    TEXT description
    DECIMAL_5_2 weight
    JSON scoring_rule
    BOOLEAN is_required
    BOOLEAN is_active
    INT rule_version
    CHAR_36 updated_by FK
    TIMESTAMP_0 effective_from
    TIMESTAMP_0 effective_to
  }
  product_green_evidence {
    CHAR_36 evidence_id PK
    CHAR_36 product_id FK
    CHAR_36 criterion_id FK
    TEXT document_url
    LONGBLOB document_file
    VARCHAR_50 document_mime
    TEXT description
    VARCHAR_255 source
    ENUM verification_status
    TIMESTAMP_0 submitted_at
    DATE valid_from
    DATE valid_to
    CHAR_36 reviewed_by FK
    TIMESTAMP_0 reviewed_at
    TEXT review_note
    TINYINT_UNSIGNED verified_score
  }
  green_claim {
    CHAR_36 claim_id PK
    CHAR_36 product_id FK
    CHAR_36 submitted_by FK
    ENUM claim_type
    VARCHAR_200 claim_title
    TEXT claim_content
    TEXT evidence_url
    LONGBLOB evidence_file
    VARCHAR_50 evidence_mime
    ENUM status
    CHAR_36 reviewed_by FK
    TEXT review_note
    TIMESTAMP_0 submitted_at
    TIMESTAMP_0 reviewed_at
  }
  green_evaluation {
    CHAR_36 evaluation_id PK
    CHAR_36 product_id FK
    CHAR_36 evaluated_by FK
    INT version
    DECIMAL_5_2 score
    ENUM status
    TEXT explanation
    TIMESTAMP_0 evaluated_at
  }
  green_evaluation_detail {
    CHAR_36 evaluation_id PK, FK
    CHAR_36 criterion_id PK, FK
    DECIMAL_5_2 score
    DECIMAL_5_2 weight_snapshot
    ENUM result
    TEXT explanation
    CHAR_36 evidence_id FK
  }
  product ||--o{ cart_item : "product_id"
  shop ||--o{ sub_order : "shop_id"
  product ||--o{ order_item : "product_id"
  user ||--o{ shop : "owner_user_id"
  category |o--o{ category : "parent_id"
  shop ||--o{ product : "shop_id"
  category |o--o{ product : "category_id"
  product ||--o{ product_image : "product_id"
  user ||--o{ product_image_file : "uploaded_by"
  product ||--o{ product_certification : "product_id"
  certification ||--o{ product_certification : "certification_id"
  user |o--o{ product_certification : "verified_by"
  user ||--o{ product_favorite : "user_id"
  product ||--o{ product_favorite : "product_id"
  user |o--o{ green_criterion : "updated_by"
  product ||--o{ product_green_evidence : "product_id"
  green_criterion ||--o{ product_green_evidence : "criterion_id"
  user |o--o{ product_green_evidence : "reviewed_by"
  product ||--o{ green_claim : "product_id"
  user ||--o{ green_claim : "submitted_by"
  user |o--o{ green_claim : "reviewed_by"
  product ||--o{ green_evaluation : "product_id"
  user |o--o{ green_evaluation : "evaluated_by"
  green_evaluation ||--o{ green_evaluation_detail : "evaluation_id"
  green_criterion ||--o{ green_evaluation_detail : "criterion_id"
  product_green_evidence |o--o{ green_evaluation_detail : "evidence_id"
```

### Bảng `shop` (model Shop)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `shop_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `owner_user_id` | CHAR(36) | FK → user(user_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `name` | VARCHAR(150) | NOT NULL |  |
| `slug` | VARCHAR(220) | UNIQUE, NOT NULL |  |
| `description` | TEXT | NULL |  |
| `logo_url` | TEXT | NULL |  |
| `brand_color` | VARCHAR(7) | NULL |  |
| `status` | ENUM(PENDING, ACTIVE, SUSPENDED, REJECTED) | NOT NULL, DEFAULT PENDING |  |
| `rating` | DECIMAL(3,2) | NOT NULL, DEFAULT 0 |  |
| `verified_at` | TIMESTAMP(0) | NULL |  |
| `rejection_reason` | TEXT | NULL |  |
| `review_note` | TEXT | NULL | Mở rộng ngoài ERD (UC-15): lý do Staff từ chối hồ sơ mở shop, Seller xem để sửa và gửi lại. |
| `shipping_fee` | DECIMAL(12,0) | NOT NULL, DEFAULT 0 |  |
| `province` | VARCHAR(100) | NULL | Mở rộng ngoài ERD: tỉnh/thành nơi shop gửi hàng, dùng ước lượng quãng đường khi tính CO2e. NULL → coi như cùng vùng với người nhận (mức trung bình). |
| `created_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `INDEX(owner_user_id)`
- `INDEX(status)`

### Bảng `category` (model Category)

Danh mục 2 cấp qua parent_id tự tham chiếu; lọc theo danh mục cha gồm cả danh mục con.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `category_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `parent_id` | CHAR(36) | FK → category(category_id) ON DELETE RESTRICT ON UPDATE CASCADE, NULL |  |
| `name` | VARCHAR(150) | NOT NULL |  |
| `slug` | VARCHAR(180) | UNIQUE, NOT NULL |  |
| `status` | ENUM(ACTIVE, INACTIVE) | NOT NULL, DEFAULT ACTIVE |  |

- `INDEX(parent_id)`

### Bảng `product` (model Product)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `product_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `shop_id` | CHAR(36) | FK → shop(shop_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `category_id` | CHAR(36) | FK → category(category_id) ON DELETE RESTRICT ON UPDATE CASCADE, NULL |  |
| `name` | VARCHAR(150) | NOT NULL |  |
| `description` | TEXT | NOT NULL |  |
| `price` | DECIMAL(12,0) | NOT NULL |  |
| `stock` | INT | NOT NULL, DEFAULT 0 |  |
| `weight_grams` | INT UNSIGNED | NULL | Khối lượng vận chuyển của một sản phẩm, tính bằng gram. |
| `status` | ENUM(DRAFT, PENDING_REVIEW, ACTIVE, HIDDEN, SUSPENDED) | NOT NULL, DEFAULT DRAFT |  |
| `green_score` | DECIMAL(5,2) | NULL | Điểm xanh 0–100; NULL khi chưa đủ dữ liệu. Không đồng nhất với Green Coins. |
| `green_evaluation_status` | ENUM(PUBLISHED, INCOMPLETE, SUPERSEDED) | NULL |  |
| `suspended_reason` | TEXT | NULL |  |
| `favorite_count` | INT | NOT NULL, DEFAULT 0 | Bộ đếm phi chuẩn hóa của product_favorite, chỉ đổi trong cùng transaction với bảng đó. |
| `created_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `INDEX(shop_id)`
- `INDEX(category_id)`
- `INDEX(status, created_at)`

### Bảng `product_image` (model ProductImage)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `image_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `image_url` | VARCHAR(500) | NOT NULL | Với ảnh tải lên, cột này lưu đường dẫn `/api/product-images/{image_file_id}`. Liên kết dùng URL, không có khóa ngoại tới tệp. |
| `sort_order` | INT | NOT NULL, DEFAULT 0 | Ảnh chính = sort_order nhỏ nhất. |

- `UNIQUE(product_id, sort_order)`

### Bảng `product_image_file` (model ProductImageFile)

Ảnh sản phẩm Seller tải lên từ máy: JPEG/PNG/WebP tối đa 5 MiB, loại tệp xác định bằng chữ ký đầu tệp. Công khai qua GET /api/product-images/:id; product_image.image_url lưu đường dẫn "/api/product-images/<id>" nên bảng product_image và ảnh chụp trong order_item giữ nguyên. Nội dung không bao giờ sửa (mỗi lần tải một id).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `image_file_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) | Mã tệp mới cho mỗi lần tải ảnh lên. |
| `uploaded_by` | CHAR(36) | FK → user(user_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL | Tài khoản của người bán tải ảnh lên. |
| `mime` | VARCHAR(20) | NOT NULL | Định dạng xác định từ nội dung tệp, chỉ nhận image/jpeg, image/png hoặc image/webp. |
| `byte_size` | INT | NOT NULL | Kích thước từ 1 đến 5.242.880 byte (5 MiB). |
| `data` | MEDIUMBLOB | NOT NULL | Dữ liệu nhị phân của ảnh. |
| `created_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP | Thời điểm tải ảnh lên. |

- `INDEX(uploaded_by, created_at)`

### Bảng `certification` (model Certification)

Loại chứng nhận (FSC, GRS, Organic, ISO 14001...). UC-20: thêm/sửa/ngưng sử dụng (is_active); không xóa loại đang được sản phẩm tham chiếu (FK RESTRICT); tên và mã chuẩn không trùng.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `certification_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `name` | VARCHAR(150) | UNIQUE, NOT NULL |  |
| `issuer` | VARCHAR(200) | NOT NULL |  |
| `standard_code` | VARCHAR(100) | UNIQUE, NULL |  |
| `description` | TEXT | NULL |  |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT true | Mở rộng ngoài ERD (UC-20 "ngưng sử dụng"): false → Seller không khai báo mới, bản ghi cũ giữ nguyên. |

### Bảng `product_certification` (model ProductCertification)

Chứng nhận cụ thể của một sản phẩm. Chỉ bản hiện hành APPROVED và expires_at > hiện tại mới được hiển thị là nhãn xanh hợp lệ (FR-04, UC-04).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `product_certification_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `certification_id` | CHAR(36) | FK → certification(certification_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `certificate_number` | VARCHAR(150) | NOT NULL |  |
| `issued_at` | DATE | NOT NULL |  |
| `expires_at` | DATE | NOT NULL |  |
| `document_url` | TEXT | NULL |  |
| `document_pdf` | LONGBLOB | NULL |  |
| `verification_status` | ENUM(PENDING, APPROVED, REJECTED, EXPIRED) | NOT NULL, DEFAULT PENDING |  |
| `verified_by` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |
| `verified_at` | TIMESTAMP(0) | NULL |  |
| `submitted_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `version_no` | INT | NOT NULL, DEFAULT 1 |  |
| `current_version` | BOOLEAN | NULL, DEFAULT true | true cho bản hiện hành, NULL cho bản lưu lịch sử. MySQL cho phép nhiều NULL trong khóa duy nhất. |
| `review_note` | TEXT | NULL |  |

- `UNIQUE(product_id, certification_id, version_no)`
- `UNIQUE(product_id, certification_id, current_version)`
- `INDEX(product_id, verification_status, expires_at)`
- `INDEX(certification_id)`
- `INDEX(verified_by)`

### Bảng `product_favorite` (model ProductFavorite)

Lượt "thả tim" của người dùng. Mở rộng ngoài ERD báo cáo (chưa có trong Chương 3.4.3).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `user_id` | CHAR(36) | PK, FK → user(user_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `product_id` | CHAR(36) | PK, FK → product(product_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `created_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `PK(user_id, product_id)`
- `INDEX(product_id)`

### Bảng `green_criterion` (model GreenCriterion)

Tiêu chí xanh theo PHIÊN BẢN bộ tiêu chí (rule_version). Admin đổi bộ tiêu chí → đóng toàn bộ dòng đang áp dụng (is_active = false, effective_to = now) và tạo bộ dòng mới rule_version + 1; KHÔNG sửa dòng cũ nên GreenEvaluationDetail lịch sử vẫn trỏ đúng tiêu chí/trọng số đã dùng. Tổng weight các dòng is_active = 100 (kiểm tra ở tầng ứng dụng vì là ràng buộc nhiều dòng).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `criterion_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `code` | VARCHAR(50) | NOT NULL | Mở rộng ngoài ERD: mã ổn định giữa các phiên bản (vd. RECYCLED_MATERIAL). Minh chứng khớp tiêu chí theo mã này nên không cần nộp lại khi Admin chỉ đổi trọng số. |
| `name` | VARCHAR(150) | NOT NULL |  |
| `description` | TEXT | NULL |  |
| `weight` | DECIMAL(5,2) | NOT NULL |  |
| `scoring_rule` | JSON | NOT NULL | Quy tắc mặc định { "type": "BINARY_EVIDENCE" } áp dụng cho minh chứng chưa có điểm do Staff chấm. |
| `is_required` | BOOLEAN | NOT NULL, DEFAULT false | Thiếu tiêu chí bắt buộc → GreenEvaluation INCOMPLETE, không công bố Green Score (UC-09, UC-20). |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT true |  |
| `rule_version` | INT | NOT NULL, DEFAULT 1 |  |
| `updated_by` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |
| `effective_from` | TIMESTAMP(0) | NOT NULL |  |
| `effective_to` | TIMESTAMP(0) | NULL |  |

- `UNIQUE(rule_version, code)`
- `INDEX(is_active)`
- `INDEX(updated_by)`

### Bảng `product_green_evidence` (model ProductGreenEvidence)

Minh chứng cho từng tiêu chí của sản phẩm (FR-13). Chỉ APPROVED, valid_from <= hiện tại < valid_to mới được tính điểm và hiển thị; tác vụ định kỳ chuyển APPROVED quá hạn sang EXPIRED (FR-25).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `evidence_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `criterion_id` | CHAR(36) | FK → green_criterion(criterion_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `document_url` | TEXT | NULL | Đúng một trong hai: URL tài liệu hoặc tệp tải lên (PDF/JPEG/PNG/WebP, tối đa 5 MiB) — CHECK ở migration. |
| `document_file` | LONGBLOB | NULL |  |
| `document_mime` | VARCHAR(50) | NULL | MIME do server nhận diện từ chữ ký tệp, không lấy từ trình duyệt. |
| `description` | TEXT | NULL |  |
| `source` | VARCHAR(255) | NULL |  |
| `verification_status` | ENUM(PENDING, APPROVED, REJECTED, EXPIRED) | NOT NULL, DEFAULT PENDING |  |
| `submitted_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `valid_from` | DATE | NOT NULL |  |
| `valid_to` | DATE | NOT NULL |  |
| `reviewed_by` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |
| `reviewed_at` | TIMESTAMP(0) | NULL |  |
| `review_note` | TEXT | NULL |  |
| `verified_score` | TINYINT UNSIGNED | NULL | Điểm 0–100 do Staff chấm khi duyệt. NULL với hồ sơ cũ chưa có điểm cụ thể. |

- `INDEX(product_id, verification_status, valid_to)`
- `INDEX(criterion_id)`
- `INDEX(reviewed_by)`

### Bảng `green_claim` (model GreenClaim)

Tuyên bố xanh của sản phẩm do Seller gửi; chỉ APPROVED mới hiển thị công khai (chống greenwashing).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `claim_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `submitted_by` | CHAR(36) | FK → user(user_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `claim_type` | ENUM(RECYCLED, ORGANIC, LOW_CARBON) | NOT NULL |  |
| `claim_title` | VARCHAR(200) | NOT NULL |  |
| `claim_content` | TEXT | NOT NULL |  |
| `evidence_url` | TEXT | NULL | Không bắt buộc; nếu có thì là URL HOẶC tệp tải lên (PDF/JPEG/PNG/WebP) — CHECK ở migration. |
| `evidence_file` | LONGBLOB | NULL |  |
| `evidence_mime` | VARCHAR(50) | NULL |  |
| `status` | ENUM(PENDING, APPROVED, REJECTED, NEEDS_INFO, WITHDRAWN) | NOT NULL, DEFAULT PENDING |  |
| `reviewed_by` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |
| `review_note` | TEXT | NULL |  |
| `submitted_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `reviewed_at` | TIMESTAMP(0) | NULL |  |

- `INDEX(product_id, status)`
- `INDEX(submitted_by)`
- `INDEX(reviewed_by)`

### Bảng `green_evaluation` (model GreenEvaluation)

Một lần tính Green Score của sản phẩm; version tăng dần theo sản phẩm. Lần mới nhất là PUBLISHED hoặc INCOMPLETE, các lần trước chuyển SUPERSEDED. score NULL khi INCOMPLETE (thiếu tiêu chí bắt buộc → không công bố). evaluated_by NULL khi do tác vụ định kỳ (hết hạn hồ sơ) tạo ra.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `evaluation_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `evaluated_by` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |
| `version` | INT | NOT NULL |  |
| `score` | DECIMAL(5,2) | NULL |  |
| `status` | ENUM(PUBLISHED, INCOMPLETE, SUPERSEDED) | NOT NULL |  |
| `explanation` | TEXT | NOT NULL |  |
| `evaluated_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `UNIQUE(product_id, version)`
- `INDEX(evaluated_by)`

### Bảng `green_evaluation_detail` (model GreenEvaluationDetail)

Kết quả từng tiêu chí trong một lần đánh giá; weight_snapshot chụp trọng số tại thời điểm chấm.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `evaluation_id` | CHAR(36) | PK, FK → green_evaluation(evaluation_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `criterion_id` | CHAR(36) | PK, FK → green_criterion(criterion_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `score` | DECIMAL(5,2) | NOT NULL |  |
| `weight_snapshot` | DECIMAL(5,2) | NOT NULL |  |
| `result` | ENUM(PASS, FAIL, PARTIAL) | NOT NULL |  |
| `explanation` | TEXT | NULL |  |
| `evidence_id` | CHAR(36) | FK → product_green_evidence(evidence_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |

- `PK(evaluation_id, criterion_id)`
- `INDEX(criterion_id)`
- `INDEX(evidence_id)`

## 3. Giỏ hàng, đơn hàng & bao bì

```mermaid
erDiagram
  cart {
    CHAR_36 cart_id PK
    CHAR_36 user_id FK, UK
  }
  cart_item {
    CHAR_36 cart_item_id PK
    CHAR_36 cart_id FK
    CHAR_36 product_id FK
    INT quantity
    INT revision
  }
  master_order {
    CHAR_36 master_order_id PK
    CHAR_36 user_id FK
    CHAR_36 request_id
    CHAR_64 request_hash
    ENUM status
    VARCHAR_150 recipient_name
    VARCHAR_20 phone
    VARCHAR_100 province
    VARCHAR_100 ward
    VARCHAR_255 address_line
    DECIMAL_16_0 subtotal
    DECIMAL_16_0 shipping_fee
    VARCHAR_32 voucher_code
    DECIMAL_16_0 voucher_discount
    INT points_used
    DECIMAL_16_0 point_discount
    DECIMAL_16_0 grand_total
    TIMESTAMP_3 created_at
    TIMESTAMP_3 updated_at
  }
  sub_order {
    CHAR_36 sub_order_id PK
    CHAR_36 master_order_id FK
    CHAR_36 shop_id FK
    VARCHAR_150 shop_name
    ENUM status
    ENUM shipping_method
    BOOLEAN eco_packaging
    CHAR_36 packaging_option_id FK
    INT attempt_count
    DECIMAL_16_0 subtotal
    DECIMAL_16_0 shipping_fee
    DECIMAL_16_0 voucher_discount
    DECIMAL_16_0 point_discount
    DECIMAL_16_0 grand_total
    TIMESTAMP_3 updated_at
  }
  packaging_option {
    CHAR_36 packaging_option_id PK
    VARCHAR_30 code UK
    VARCHAR_100 name
    VARCHAR_255 description
    INT_UNSIGNED emission_g_co2e
    BOOLEAN is_eco
    BOOLEAN is_default
    BOOLEAN is_active
    INT sort_order
  }
  order_item {
    CHAR_36 order_item_id PK
    CHAR_36 sub_order_id FK
    CHAR_36 product_id FK
    VARCHAR_150 product_name
    VARCHAR_500 image_url
    DECIMAL_12_0 unit_price
    INT quantity
    CHAR_36 source_cart_item_id
    INT source_cart_revision
  }
  user ||--o| cart : "user_id"
  cart ||--o{ cart_item : "cart_id"
  product ||--o{ cart_item : "product_id"
  user ||--o{ master_order : "user_id"
  master_order ||--o{ sub_order : "master_order_id"
  shop ||--o{ sub_order : "shop_id"
  packaging_option |o--o{ sub_order : "packaging_option_id"
  sub_order ||--o{ order_item : "sub_order_id"
  product ||--o{ order_item : "product_id"
  master_order |o--o{ green_point_transaction : "master_order_id"
  sub_order |o--o{ green_point_transaction : "sub_order_id"
  master_order ||--o| payment : "master_order_id"
  sub_order ||--o| refund : "sub_order_id"
  master_order ||--o| promotion_redemption : "master_order_id"
  sub_order ||--o| shipment : "sub_order_id"
  sub_order ||--o| carbon_metric : "sub_order_id"
  sub_order ||--o{ order_status_event : "sub_order_id"
```

### Bảng `cart` (model Cart)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `cart_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE CASCADE ON UPDATE CASCADE, UNIQUE, NOT NULL |  |

### Bảng `cart_item` (model CartItem)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `cart_item_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `cart_id` | CHAR(36) | FK → cart(cart_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `quantity` | INT | NOT NULL |  |
| `revision` | INT | NOT NULL, DEFAULT 1 |  |

- `UNIQUE(cart_id, product_id)`
- `INDEX(product_id)`

### Bảng `master_order` (model MasterOrder)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `master_order_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `request_id` | CHAR(36) | NOT NULL |  |
| `request_hash` | CHAR(64) | NOT NULL |  |
| `status` | ENUM(AWAITING_PAYMENT, PROCESSING, SHIPPING, DELIVERY_ISSUE, COMPLETED, CANCELLED) | NOT NULL |  |
| `recipient_name` | VARCHAR(150) | NOT NULL |  |
| `phone` | VARCHAR(20) | NOT NULL |  |
| `province` | VARCHAR(100) | NOT NULL |  |
| `ward` | VARCHAR(100) | NOT NULL |  |
| `address_line` | VARCHAR(255) | NOT NULL |  |
| `subtotal` | DECIMAL(16,0) | NOT NULL |  |
| `shipping_fee` | DECIMAL(16,0) | NOT NULL |  |
| `voucher_code` | VARCHAR(32) | NULL | Mã voucher tại thời điểm đặt hàng. Hệ thống đếm lượt dùng trong `promotion_redemption`. |
| `voucher_discount` | DECIMAL(16,0) | NOT NULL |  |
| `points_used` | INT | NOT NULL |  |
| `point_discount` | DECIMAL(16,0) | NOT NULL |  |
| `grand_total` | DECIMAL(16,0) | NOT NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `updated_at` | TIMESTAMP(3) | NOT NULL, tự cập nhật khi sửa |  |

- `UNIQUE(user_id, request_id)`
- `INDEX(user_id, created_at)`

### Bảng `sub_order` (model SubOrder)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `sub_order_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `master_order_id` | CHAR(36) | FK → master_order(master_order_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `shop_id` | CHAR(36) | FK → shop(shop_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `shop_name` | VARCHAR(150) | NOT NULL |  |
| `status` | ENUM(AWAITING_PAYMENT, PROCESSING, READY, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, DELIVERY_FAILED, CANCELLED) | NOT NULL |  |
| `shipping_method` | ENUM(STANDARD, GREEN) | NOT NULL, DEFAULT STANDARD |  |
| `eco_packaging` | BOOLEAN | NOT NULL, DEFAULT false | Bản sao packaging_option.is_eco lúc đặt hàng (giữ cho đơn cũ chưa có packaging_option_id). |
| `packaging_option_id` | CHAR(36) | FK → packaging_option(packaging_option_id) ON DELETE RESTRICT ON UPDATE CASCADE, NULL | Bao bì khách chọn cho đơn con (Eco-Packaging). NULL ở đơn tạo trước khi có bảng packaging_option. |
| `attempt_count` | INT | NOT NULL, DEFAULT 0 | UC-12: số lần giao thất bại; tối đa MAX_DELIVERY_ATTEMPTS (2), hết lượt chỉ còn hủy và hoàn hàng về shop. |
| `subtotal` | DECIMAL(16,0) | NOT NULL |  |
| `shipping_fee` | DECIMAL(16,0) | NOT NULL |  |
| `voucher_discount` | DECIMAL(16,0) | NOT NULL |  |
| `point_discount` | DECIMAL(16,0) | NOT NULL |  |
| `grand_total` | DECIMAL(16,0) | NOT NULL |  |
| `updated_at` | TIMESTAMP(3) | NOT NULL, tự cập nhật khi sửa |  |

- `UNIQUE(master_order_id, shop_id)`
- `INDEX(shop_id, status)`
- `INDEX(packaging_option_id)`

### Bảng `packaging_option` (model PackagingOption)

Lựa chọn bao bì khi đặt hàng (Eco-Packaging, bản tối giản thay cho bảng order_packaging của ERD ban đầu). Danh sách là dữ liệu tham chiếu (migration + seed), không có màn hình quản lý.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `packaging_option_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `code` | VARCHAR(30) | UNIQUE, NOT NULL |  |
| `name` | VARCHAR(100) | NOT NULL |  |
| `description` | VARCHAR(255) | NULL |  |
| `emission_g_co2e` | INT UNSIGNED | NOT NULL | Phát thải ước tính cho một kiện bao bì, gram CO2e (giá trị minh họa, xem carbon-factors.ts). |
| `is_eco` | BOOLEAN | NOT NULL, DEFAULT false | true: bao bì xanh (giấy tái chế, túi tái sử dụng) → được thưởng Green Coins khi giao thành công. |
| `is_default` | BOOLEAN | NOT NULL, DEFAULT false | Bao bì dùng khi khách không chọn; cũng là mốc so sánh khi tính CO2e tiết kiệm. |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT true |  |
| `sort_order` | INT | NOT NULL, DEFAULT 0 |  |

### Bảng `order_item` (model OrderItem)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `order_item_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `product_name` | VARCHAR(150) | NOT NULL |  |
| `image_url` | VARCHAR(500) | NULL |  |
| `unit_price` | DECIMAL(12,0) | NOT NULL |  |
| `quantity` | INT | NOT NULL |  |
| `source_cart_item_id` | CHAR(36) | NULL |  |
| `source_cart_revision` | INT | NULL |  |

- `INDEX(sub_order_id)`
- `INDEX(product_id)`
- `INDEX(source_cart_item_id)`

## 4. Thanh toán & hoàn tiền

```mermaid
erDiagram
  payment {
    CHAR_36 payment_id PK
    CHAR_36 master_order_id FK, UK
    ENUM method
    ENUM status
    DECIMAL_16_0 amount
    TIMESTAMP_3 expires_at
    TIMESTAMP_3 created_at
    TIMESTAMP_3 resolved_at
    TIMESTAMP_3 cod_reconciled_at
    VARCHAR_15 vnpay_transaction_no UK
    ENUM late_resolution
    VARCHAR_255 late_resolution_note
    CHAR_36 late_resolved_by FK
    TIMESTAMP_3 late_resolved_at
  }
  refund {
    CHAR_36 refund_id PK
    CHAR_36 payment_id FK
    CHAR_36 sub_order_id FK, UK
    DECIMAL_16_0 amount
    ENUM status
    VARCHAR_500 reason
    CHAR_36 requested_by FK
    CHAR_36 processed_by FK
    VARCHAR_255 process_note
    TIMESTAMP_3 created_at
    TIMESTAMP_3 processed_at
  }
  payment_event {
    INT payment_event_id PK
    CHAR_36 payment_id FK
    ENUM status
    TIMESTAMP_3 created_at
  }
  master_order ||--o| payment : "master_order_id"
  user |o--o{ payment : "late_resolved_by"
  payment ||--o{ refund : "payment_id"
  sub_order ||--o| refund : "sub_order_id"
  user |o--o{ refund : "requested_by"
  user |o--o{ refund : "processed_by"
  payment ||--o{ payment_event : "payment_id"
```

### Bảng `payment` (model Payment)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `payment_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `master_order_id` | CHAR(36) | FK → master_order(master_order_id) ON DELETE RESTRICT ON UPDATE CASCADE, UNIQUE, NOT NULL |  |
| `method` | ENUM(COD, MOCK, VNPAY) | NOT NULL |  |
| `status` | ENUM(PENDING, SUCCEEDED, FAILED, EXPIRED, CANCELLED, PENDING_MANUAL_RECONCILIATION) | NOT NULL |  |
| `amount` | DECIMAL(16,0) | NOT NULL |  |
| `expires_at` | TIMESTAMP(3) | NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `resolved_at` | TIMESTAMP(3) | NULL |  |
| `cod_reconciled_at` | TIMESTAMP(3) | NULL |  |
| `vnpay_transaction_no` | VARCHAR(15) | UNIQUE, NULL |  |
| `late_resolution` | ENUM(REFUNDED, NOT_CHARGED) | NULL |  |
| `late_resolution_note` | VARCHAR(255) | NULL |  |
| `late_resolved_by` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |
| `late_resolved_at` | TIMESTAMP(3) | NULL |  |

- `INDEX(status, expires_at)`
- `INDEX(late_resolved_by)`

### Bảng `refund` (model Refund)

Hoàn tiền cho đơn con đã thanh toán online (MOCK/VNPAY SUCCEEDED) rồi bị hủy (UC-07, UC-19). Chế độ demo: Admin bấm xác nhận đã hoàn → COMPLETED; hệ thống KHÔNG gọi API hoàn tiền của cổng thật. Đơn COD bị hủy không sinh refund (chưa thu tiền) mà giảm payment.amount phải thu.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `refund_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `payment_id` | CHAR(36) | FK → payment(payment_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT ON UPDATE CASCADE, UNIQUE, NOT NULL |  |
| `amount` | DECIMAL(16,0) | NOT NULL |  |
| `status` | ENUM(PENDING, COMPLETED) | NOT NULL, DEFAULT PENDING |  |
| `reason` | VARCHAR(500) | NOT NULL |  |
| `requested_by` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |
| `processed_by` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |
| `process_note` | VARCHAR(255) | NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `processed_at` | TIMESTAMP(3) | NULL |  |

- `INDEX(payment_id)`
- `INDEX(status, created_at)`
- `INDEX(requested_by)`
- `INDEX(processed_by)`

### Bảng `payment_event` (model PaymentEvent)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `payment_event_id` | INT | PK, NOT NULL, AUTO_INCREMENT |  |
| `payment_id` | CHAR(36) | FK → payment(payment_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `status` | ENUM(PENDING, SUCCEEDED, FAILED, EXPIRED, CANCELLED, PENDING_MANUAL_RECONCILIATION) | NOT NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `INDEX(payment_id, payment_event_id)`

## 5. Vận chuyển & Carbon

```mermaid
erDiagram
  shipment {
    CHAR_36 shipment_id PK
    CHAR_36 sub_order_id FK, UK
    VARCHAR_80 tracking_code UK
    ENUM provider
    ENUM dispatch_status
    TIMESTAMP_3 dispatch_started_at
    TIMESTAMP_3 provider_status_at
    TIMESTAMP_3 created_at
  }
  carbon_metric {
    CHAR_36 carbon_metric_id PK
    CHAR_36 sub_order_id FK, UK
    ENUM shipping_method
    VARCHAR_30 packaging_code
    INT_UNSIGNED weight_grams
    BOOLEAN weight_estimated
    ENUM distance_band
    INT_UNSIGNED distance_km
    INT_UNSIGNED shipping_g_co2e
    INT_UNSIGNED packaging_g_co2e
    INT_UNSIGNED total_g_co2e
    INT_UNSIGNED baseline_g_co2e
    INT saved_g_co2e
    VARCHAR_30 factor_version
    TIMESTAMP_3 created_at
  }
  order_status_event {
    INT order_status_event_id PK
    CHAR_36 sub_order_id FK
    CHAR_36 actor_user_id FK
    ENUM status
    ENUM source
    VARCHAR_500 note
    TIMESTAMP_3 created_at
  }
  sub_order ||--o| shipment : "sub_order_id"
  sub_order ||--o| carbon_metric : "sub_order_id"
  sub_order ||--o{ order_status_event : "sub_order_id"
  user |o--o{ order_status_event : "actor_user_id"
```

### Bảng `shipment` (model Shipment)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `shipment_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT ON UPDATE CASCADE, UNIQUE, NOT NULL |  |
| `tracking_code` | VARCHAR(80) | UNIQUE, NULL |  |
| `provider` | ENUM(SIMULATION, AHAMOVE_STAGING) | NOT NULL, DEFAULT SIMULATION |  |
| `dispatch_status` | ENUM(PENDING, CREATING, CREATED, FAILED, UNKNOWN) | NOT NULL, DEFAULT CREATED |  |
| `dispatch_started_at` | TIMESTAMP(3) | NULL |  |
| `provider_status_at` | TIMESTAMP(3) | NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

### Bảng `carbon_metric` (model CarbonMetric)

Ảnh chụp ước tính CO2e của một đơn con lúc đặt hàng: E = W/1000 · D · EF_mode + EF_pack. Không tính lại khi hệ số đổi (factor_version ghi bộ hệ số đã dùng) nên báo cáo lịch sử không bị sửa ngược. baseline = cùng đơn nhưng giao STANDARD với bao bì mặc định; saved = baseline − total.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `carbon_metric_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT ON UPDATE CASCADE, UNIQUE, NOT NULL |  |
| `shipping_method` | ENUM(STANDARD, GREEN) | NOT NULL |  |
| `packaging_code` | VARCHAR(30) | NOT NULL |  |
| `weight_grams` | INT UNSIGNED | NOT NULL |  |
| `weight_estimated` | BOOLEAN | NOT NULL | true khi có sản phẩm chưa khai báo khối lượng → dùng khối lượng mặc định cho món đó. |
| `distance_band` | ENUM(SAME_PROVINCE, SAME_REGION, OTHER_REGION) | NOT NULL |  |
| `distance_km` | INT UNSIGNED | NOT NULL |  |
| `shipping_g_co2e` | INT UNSIGNED | NOT NULL |  |
| `packaging_g_co2e` | INT UNSIGNED | NOT NULL |  |
| `total_g_co2e` | INT UNSIGNED | NOT NULL |  |
| `baseline_g_co2e` | INT UNSIGNED | NOT NULL |  |
| `saved_g_co2e` | INT | NOT NULL |  |
| `factor_version` | VARCHAR(30) | NOT NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `INDEX(created_at)`

### Bảng `order_status_event` (model OrderStatusEvent)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `order_status_event_id` | INT | PK, NOT NULL, AUTO_INCREMENT |  |
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL |  |
| `actor_user_id` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |
| `status` | ENUM(AWAITING_PAYMENT, PROCESSING, READY, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, DELIVERY_FAILED, CANCELLED) | NOT NULL |  |
| `source` | ENUM(SELLER, SIMULATION, MANUAL, AHAMOVE, CUSTOMER) | NULL |  |
| `note` | VARCHAR(500) | NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `INDEX(sub_order_id, order_status_event_id)`
- `INDEX(actor_user_id)`

## 6. Green Coins

```mermaid
erDiagram
  green_point_account {
    CHAR_36 account_id PK
    CHAR_36 user_id FK, UK
    BIGINT balance
    TIMESTAMP_0 updated_at
  }
  green_point_rule {
    CHAR_36 rule_id PK
    INT version UK
    INT vnd_per_point
    INT green_multiplier_pct
    INT eco_packaging_bonus
    BOOLEAN is_active
    TIMESTAMP_0 effective_from
    TIMESTAMP_0 effective_to
    CHAR_36 updated_by FK
  }
  green_point_transaction {
    CHAR_36 transaction_id PK
    CHAR_36 account_id FK
    ENUM type
    INT points
    BIGINT balance_after
    VARCHAR_100 idempotency_key UK
    CHAR_36 master_order_id FK
    CHAR_36 sub_order_id FK
    CHAR_36 rule_id FK
    VARCHAR_255 note
    TIMESTAMP_3 created_at
  }
  user ||--o| green_point_account : "user_id"
  user |o--o{ green_point_rule : "updated_by"
  green_point_account ||--o{ green_point_transaction : "account_id"
  master_order |o--o{ green_point_transaction : "master_order_id"
  sub_order |o--o{ green_point_transaction : "sub_order_id"
  green_point_rule |o--o{ green_point_transaction : "rule_id"
```

### Bảng `green_point_account` (model GreenPointAccount)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `account_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE CASCADE ON UPDATE CASCADE, UNIQUE, NOT NULL |  |
| `balance` | BIGINT | NOT NULL, DEFAULT 0 |  |
| `updated_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP, tự cập nhật khi sửa |  |

### Bảng `green_point_rule` (model GreenPointRule)

Quy tắc tích điểm theo PHIÊN BẢN (cùng cách với green_criterion): Admin đổi quy tắc → đóng dòng đang áp dụng (is_active = false, effective_to = now) và tạo dòng version + 1. Bút toán EARN trỏ tới đúng phiên bản đã dùng nên lịch sử không bị sửa ngược. Điểm = floor(tiền hàng thực trả / vnd_per_point), nhân green_multiplier_pct/100 nếu giao GREEN, cộng eco_packaging_bonus nếu chọn bao bì xanh.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `rule_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `version` | INT | UNIQUE, NOT NULL |  |
| `vnd_per_point` | INT | NOT NULL |  |
| `green_multiplier_pct` | INT | NOT NULL |  |
| `eco_packaging_bonus` | INT | NOT NULL |  |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT true |  |
| `effective_from` | TIMESTAMP(0) | NOT NULL |  |
| `effective_to` | TIMESTAMP(0) | NULL |  |
| `updated_by` | CHAR(36) | FK → user(user_id) ON DELETE SET NULL ON UPDATE CASCADE, NULL |  |

- `INDEX(is_active)`
- `INDEX(updated_by)`

### Bảng `green_point_transaction` (model GreenPointTransaction)

Sổ cái điểm: mỗi lần số dư đổi có đúng một dòng. idempotency_key UNIQUE (vd. earn:{subOrderId}, spend:{masterOrderId}) chặn cộng/trừ trùng khi webhook hoặc thao tác bị lặp lại.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `transaction_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `account_id` | CHAR(36) | FK → green_point_account(account_id) ON DELETE CASCADE ON UPDATE CASCADE, NOT NULL |  |
| `type` | ENUM(EARN, SPEND, REFUND, REVOKE, ADJUST) | NOT NULL |  |
| `points` | INT | NOT NULL | Số điểm có dấu: dương = cộng, âm = trừ (CHECK points <> 0 ở migration). |
| `balance_after` | BIGINT | NOT NULL |  |
| `idempotency_key` | VARCHAR(100) | UNIQUE, NOT NULL |  |
| `master_order_id` | CHAR(36) | FK → master_order(master_order_id) ON DELETE RESTRICT ON UPDATE CASCADE, NULL |  |
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT ON UPDATE CASCADE, NULL |  |
| `rule_id` | CHAR(36) | FK → green_point_rule(rule_id) ON DELETE RESTRICT ON UPDATE CASCADE, NULL |  |
| `note` | VARCHAR(255) | NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

- `INDEX(account_id, created_at)`
- `INDEX(type, created_at)`
- `INDEX(master_order_id)`
- `INDEX(sub_order_id)`
- `INDEX(rule_id)`

## 7. Khuyến mãi

```mermaid
erDiagram
  promotion {
    CHAR_36 promotion_id PK
    VARCHAR_32 code UK
    VARCHAR_150 name
    ENUM type
    DECIMAL_12_0 value
    DECIMAL_16_0 min_subtotal
    DECIMAL_12_0 max_discount
    DATETIME_3 starts_at
    DATETIME_3 ends_at
    BOOLEAN active
    ENUM eligibility
    INT min_referrals
    INT per_user_limit
    DECIMAL_5_2 min_green_score
    DATETIME_3 created_at
    DATETIME_3 activated_at
  }
  referral {
    CHAR_36 referral_id PK
    CHAR_36 inviter_id FK
    CHAR_36 invitee_id FK, UK
    ENUM status
    TIMESTAMP_3 created_at
    TIMESTAMP_3 qualified_at
  }
  promotion_redemption {
    CHAR_36 redemption_id PK
    CHAR_36 promotion_id FK
    CHAR_36 user_id FK
    CHAR_36 master_order_id FK, UK
    ENUM status
    TIMESTAMP_3 created_at
    TIMESTAMP_3 released_at
  }
  user ||--o{ referral : "inviter_id"
  user ||--o| referral : "invitee_id"
  promotion ||--o{ promotion_redemption : "promotion_id"
  user ||--o{ promotion_redemption : "user_id"
  master_order ||--o| promotion_redemption : "master_order_id"
```

### Bảng `promotion` (model Promotion)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `promotion_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) | Mã định danh chương trình ưu đãi. |
| `code` | VARCHAR(32) | UNIQUE, NOT NULL | Mã voucher người mua nhập khi thanh toán. |
| `name` | VARCHAR(150) | NOT NULL | Tên hiển thị của chương trình. |
| `type` | ENUM(FIXED, PERCENT) | NOT NULL | FIXED giảm số tiền cố định. PERCENT giảm theo tỷ lệ phần trăm. |
| `value` | DECIMAL(12,0) | NOT NULL | Số đồng hoặc tỷ lệ phần trăm tùy theo loại ưu đãi. |
| `min_subtotal` | DECIMAL(16,0) | NOT NULL, DEFAULT 0 | Tiền hàng tối thiểu tính bằng đồng, chưa gồm phí giao. |
| `max_discount` | DECIMAL(12,0) | NULL | Mức giảm tối đa tính bằng đồng. NULL nếu không đặt trần riêng. |
| `starts_at` | DATETIME(3) | NOT NULL | Thời điểm bắt đầu áp dụng, tính cả mốc này. |
| `ends_at` | DATETIME(3) | NOT NULL | Thời điểm ngừng áp dụng, phải sau thời điểm bắt đầu. |
| `active` | BOOLEAN | NOT NULL, DEFAULT true | Admin có thể ngừng áp dụng voucher trước hạn. |
| `eligibility` | ENUM(ALL, NEW_CUSTOMER, REFERRER) | NOT NULL, DEFAULT ALL | ALL dành cho mọi tài khoản. NEW_CUSTOMER yêu cầu chưa có đơn tổng nào còn hiệu lực. REFERRER yêu cầu người mời đạt số lượt mời hợp lệ. |
| `min_referrals` | INT | NOT NULL, DEFAULT 1 | Số bạn tối thiểu đã đạt QUALIFIED, lớn hơn 0. Chỉ xét với REFERRER. |
| `per_user_limit` | INT | NOT NULL, DEFAULT 1 | Số lượt APPLIED tối đa của một tài khoản đối với voucher này, lớn hơn 0. |
| `min_green_score` | DECIMAL(5,2) | NULL | Ngưỡng từ 0 đến 100. Ít nhất một sản phẩm đã chọn phải có Green Score công khai đạt ngưỡng. NULL nếu bỏ điều kiện này. |
| `created_at` | DATETIME(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP | Lúc Admin tạo voucher. Chuông báo khuyến mãi từ mốc muộn nhất trong created_at, starts_at, activated_at (voucher REFERRER: cả lúc lời mời thứ min_referrals đủ điều kiện). |
| `activated_at` | DATETIME(3) | NULL | Lần gần nhất Admin bật lại voucher đang tắt. Chuông thông báo báo lại voucher từ mốc này. NULL nếu chưa từng bật lại. |

- `INDEX(active, starts_at, ends_at)`

### Bảng `referral` (model Referral)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `referral_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) | Mã định danh lời mời. |
| `inviter_id` | CHAR(36) | FK → user(user_id) ON DELETE RESTRICT ON UPDATE RESTRICT, NOT NULL | Tài khoản sở hữu mã mời. Một người có thể mời nhiều bạn. |
| `invitee_id` | CHAR(36) | FK → user(user_id) ON DELETE RESTRICT ON UPDATE RESTRICT, UNIQUE, NOT NULL | Tài khoản đăng ký bằng mã mời. Mỗi người chỉ được mời một lần và không thể tự mời. |
| `status` | ENUM(PENDING, QUALIFIED) | NOT NULL, DEFAULT PENDING | PENDING khi đăng ký. Lần đầu người được mời có đơn con giao thành công, lời mời chuyển sang QUALIFIED. |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP | Thời điểm ghi nhận lời mời khi đăng ký. |
| `qualified_at` | TIMESTAMP(3) | NULL | Thời điểm lời mời đủ điều kiện. NULL khi còn chờ. |

- `INDEX(inviter_id, status)`

### Bảng `promotion_redemption` (model PromotionRedemption)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `redemption_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) | Mã định danh lượt dùng voucher. |
| `promotion_id` | CHAR(36) | FK → promotion(promotion_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL | Chương trình ưu đãi đã áp dụng. |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE RESTRICT ON UPDATE CASCADE, NOT NULL | Tài khoản sử dụng voucher. |
| `master_order_id` | CHAR(36) | FK → master_order(master_order_id) ON DELETE RESTRICT ON UPDATE CASCADE, UNIQUE, NOT NULL | Đơn tổng sử dụng voucher. Mỗi đơn tổng có tối đa một lượt dùng. |
| `status` | ENUM(APPLIED, RELEASED) | NOT NULL, DEFAULT APPLIED | Chỉ APPLIED được tính vào hạn mức. Hủy một phần đơn vẫn giữ lượt dùng. |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP | Thời điểm áp dụng voucher khi đặt hàng. |
| `released_at` | TIMESTAMP(3) | NULL | Thời điểm chuyển sang RELEASED khi hủy toàn bộ đơn, kể cả khi thanh toán trực tuyến thất bại hoặc hết hạn. NULL nếu lượt vẫn được tính. |

- `INDEX(user_id, promotion_id, status)`

## Ràng buộc bổ sung trong MySQL

Các tệp [migration SQL](../../backend/prisma/migrations) khai báo thêm các ràng buộc `CHECK`. Những ràng buộc liên quan đến ảnh và khuyến mãi gồm các nhóm sau.

- [Tệp ảnh](../../backend/prisma/migrations/20261212090000_product_image_upload/migration.sql) chỉ nhận JPEG, PNG hoặc WebP và có kích thước từ 1 byte đến 5 MiB.
- [Thời hạn và tỷ lệ giảm](../../backend/prisma/migrations/20261125120000_commerce_check_constraints/migration.sql) yêu cầu `ends_at > starts_at` và `value` trong khoảng 0–100 với loại PERCENT.
- [Lời mời và lượt dùng](../../backend/prisma/migrations/20261213120000_account_vouchers/migration.sql) yêu cầu `inviter_id <> invitee_id`, `min_referrals > 0` và `per_user_limit > 0`.
- [Ngưỡng Green Score](../../backend/prisma/migrations/20261214090000_promotion_green_score/migration.sql) cho phép `min_green_score` bằng NULL hoặc nằm trong khoảng 0–100, kể cả hai đầu mút.
