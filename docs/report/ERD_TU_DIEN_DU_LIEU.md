# Phụ lục mục 3.4 — ERD và từ điển dữ liệu sinh từ schema Prisma

> Tệp được sinh tự động bởi `node backend/scripts/generate-data-dictionary.mjs` từ `backend/prisma/schema/*.prisma`.
> Không sửa tay — sửa schema rồi chạy lại. Mô tả cột lấy từ chú thích `///` trong schema; cột trống mô tả giữ nguyên
> mô tả đang có trong báo cáo. Kiểu dữ liệu là kiểu MySQL thật (Prisma 7 + MySQL 8.4).

Tổng số bảng: **36** (7 miền).

| Miền | Bảng |
|---|---|
| Tài khoản & phân quyền | `user`, `revoked_token`, `role`, `user_role`, `permission`, `role_permission`, `address`, `audit_log` |
| Shop, sản phẩm & kiểm duyệt xanh | `shop`, `category`, `product`, `product_image`, `certification`, `product_certification`, `product_favorite`, `green_criterion`, `product_green_evidence`, `green_claim`, `green_evaluation`, `green_evaluation_detail` |
| Giỏ hàng, đơn hàng & bao bì | `cart`, `cart_item`, `master_order`, `sub_order`, `packaging_option`, `order_item` |
| Thanh toán & hoàn tiền | `payment`, `refund`, `payment_event` |
| Vận chuyển & Carbon | `shipment`, `carbon_metric`, `order_status_event` |
| Green Coins | `green_point_account`, `green_point_rule`, `green_point_transaction` |
| Khuyến mãi | `promotion` |

## 1. Tài khoản & phân quyền

```mermaid
erDiagram
  user {
    CHAR_36 user_id PK
    VARCHAR_150 full_name
    VARCHAR_255 email UK
    VARCHAR_255 password_hash
    VARCHAR_20 phone UK
    VARCHAR_30 status
    TIMESTAMP_0 created_at
    TIMESTAMP_0 updated_at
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
    CHAR_36 user_id PK
    CHAR_36 role_id PK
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
    CHAR_36 role_id PK
    CHAR_36 permission_id PK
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
  user ||--o{ revoked_token : "userId"
  user ||--o{ user_role : "userId"
  role ||--o{ user_role : "roleId"
  role ||--o{ role_permission : "roleId"
  permission ||--o{ role_permission : "permissionId"
  user ||--o{ address : "userId"
  user |o--o{ audit_log : "actorUserId"
  user ||--o{ cart : "userId"
  user ||--o{ master_order : "userId"
  user ||--o{ green_point_account : "userId"
  user |o--o{ green_point_rule : "updatedById"
  user |o--o{ refund : "requestedById"
  user |o--o{ refund : "processedById"
  user |o--o{ order_status_event : "actorUserId"
  user ||--o{ shop : "ownerId"
  user |o--o{ product_certification : "verifiedById"
  user ||--o{ product_favorite : "userId"
  user |o--o{ green_criterion : "updatedById"
  user |o--o{ product_green_evidence : "reviewedById"
  user ||--o{ green_claim : "submittedById"
  user |o--o{ green_claim : "reviewedById"
  user |o--o{ green_evaluation : "evaluatedById"
```

### Bảng `user` (model User)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `user_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `full_name` | VARCHAR(150) | NOT NULL |  |
| `email` | VARCHAR(255) | UNIQUE, NOT NULL |  |
| `password_hash` | VARCHAR(255) | NOT NULL |  |
| `phone` | VARCHAR(20) | UNIQUE, NULL |  |
| `status` | VARCHAR(30) | NOT NULL, DEFAULT "ACTIVE" |  |
| `created_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `updated_at` | TIMESTAMP(0) | NULL, tự cập nhật khi sửa |  |

### Bảng `revoked_token` (model RevokedToken)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `jti` | CHAR(36) | PK, NOT NULL |  |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE CASCADE, NOT NULL |  |
| `expires_at` | TIMESTAMP(0) | NOT NULL |  |
| `revoked_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(user_id); INDEX(expires_at).

### Bảng `role` (model Role)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `role_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `name` | VARCHAR(30) | UNIQUE, NOT NULL |  |
| `description` | TEXT | NULL |  |

### Bảng `user_role` (model UserRole)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `user_id` | CHAR(36) | PK, FK → user(user_id) ON DELETE CASCADE, NOT NULL |  |
| `role_id` | CHAR(36) | PK, FK → role(role_id) ON DELETE RESTRICT, NOT NULL |  |
| `assigned_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

Ràng buộc/chỉ mục nhiều cột: PK(user_id, role_id); INDEX(role_id).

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
| `role_id` | CHAR(36) | PK, FK → role(role_id) ON DELETE CASCADE, NOT NULL |  |
| `permission_id` | CHAR(36) | PK, FK → permission(permission_id) ON DELETE CASCADE, NOT NULL |  |
| `assigned_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

Ràng buộc/chỉ mục nhiều cột: PK(role_id, permission_id); INDEX(permission_id).

### Bảng `address` (model Address)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `address_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE CASCADE, NOT NULL |  |
| `recipient_name` | VARCHAR(150) | NOT NULL |  |
| `phone` | VARCHAR(20) | NOT NULL |  |
| `province` | VARCHAR(100) | NOT NULL |  |
| `ward` | VARCHAR(100) | NOT NULL |  |
| `address_line` | VARCHAR(255) | NOT NULL |  |
| `is_default` | BOOLEAN | NOT NULL, DEFAULT false |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(user_id).

### Bảng `audit_log` (model AuditLog)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `audit_log_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `actor_user_id` | CHAR(36) | FK → user(user_id) ON DELETE SETNULL, NULL |  |
| `action` | VARCHAR(100) | NOT NULL |  |
| `entity_type` | VARCHAR(100) | NOT NULL |  |
| `entity_id` | CHAR(36) | NOT NULL |  |
| `old_value` | JSON | NULL |  |
| `new_value` | JSON | NULL |  |
| `note` | TEXT | NULL |  |
| `created_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(actor_user_id); INDEX(entity_type, entity_id).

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
    CHAR_36 user_id PK
    CHAR_36 product_id PK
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
    CHAR_36 evaluation_id PK
    CHAR_36 criterion_id PK
    DECIMAL_5_2 score
    DECIMAL_5_2 weight_snapshot
    ENUM result
    TEXT explanation
    CHAR_36 evidence_id FK
  }
  product ||--o{ cart_item : "productId"
  shop ||--o{ sub_order : "shopId"
  product ||--o{ order_item : "productId"
  user ||--o{ shop : "ownerId"
  category |o--o{ category : "parentId"
  shop ||--o{ product : "shopId"
  category |o--o{ product : "categoryId"
  product ||--o{ product_image : "productId"
  product ||--o{ product_certification : "productId"
  certification ||--o{ product_certification : "certificationId"
  user |o--o{ product_certification : "verifiedById"
  user ||--o{ product_favorite : "userId"
  product ||--o{ product_favorite : "productId"
  user |o--o{ green_criterion : "updatedById"
  product ||--o{ product_green_evidence : "productId"
  green_criterion ||--o{ product_green_evidence : "criterionId"
  user |o--o{ product_green_evidence : "reviewedById"
  product ||--o{ green_claim : "productId"
  user ||--o{ green_claim : "submittedById"
  user |o--o{ green_claim : "reviewedById"
  product ||--o{ green_evaluation : "productId"
  user |o--o{ green_evaluation : "evaluatedById"
  green_evaluation ||--o{ green_evaluation_detail : "evaluationId"
  green_criterion ||--o{ green_evaluation_detail : "criterionId"
  product_green_evidence |o--o{ green_evaluation_detail : "evidenceId"
```

### Bảng `shop` (model Shop)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `shop_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `owner_user_id` | CHAR(36) | FK → user(user_id) ON DELETE RESTRICT, NOT NULL |  |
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

Ràng buộc/chỉ mục nhiều cột: INDEX(owner_user_id); INDEX(status).

### Bảng `category` (model Category)

Danh mục 2 cấp qua parent_id tự tham chiếu; lọc theo danh mục cha gồm cả danh mục con.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `category_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `parent_id` | CHAR(36) | FK → category(category_id) ON DELETE RESTRICT, NULL |  |
| `name` | VARCHAR(150) | NOT NULL |  |
| `slug` | VARCHAR(180) | UNIQUE, NOT NULL |  |
| `status` | ENUM(ACTIVE, INACTIVE) | NOT NULL, DEFAULT ACTIVE |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(parent_id).

### Bảng `product` (model Product)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `product_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `shop_id` | CHAR(36) | FK → shop(shop_id) ON DELETE RESTRICT, NOT NULL |  |
| `category_id` | CHAR(36) | FK → category(category_id) ON DELETE RESTRICT, NULL |  |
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

Ràng buộc/chỉ mục nhiều cột: INDEX(shop_id); INDEX(category_id); INDEX(status, created_at).

### Bảng `product_image` (model ProductImage)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `image_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE CASCADE, NOT NULL |  |
| `image_url` | VARCHAR(500) | NOT NULL |  |
| `sort_order` | INT | NOT NULL, DEFAULT 0 | Ảnh chính = sort_order nhỏ nhất. |

Ràng buộc/chỉ mục nhiều cột: UNIQUE(product_id, sort_order).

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
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE CASCADE, NOT NULL |  |
| `certification_id` | CHAR(36) | FK → certification(certification_id) ON DELETE RESTRICT, NOT NULL |  |
| `certificate_number` | VARCHAR(150) | NOT NULL |  |
| `issued_at` | DATE | NOT NULL |  |
| `expires_at` | DATE | NOT NULL |  |
| `document_url` | TEXT | NULL |  |
| `document_pdf` | LONGBLOB | NULL |  |
| `verification_status` | ENUM(PENDING, APPROVED, REJECTED, EXPIRED) | NOT NULL, DEFAULT PENDING |  |
| `verified_by` | CHAR(36) | FK → user(user_id) ON DELETE SETNULL, NULL |  |
| `verified_at` | TIMESTAMP(0) | NULL |  |
| `submitted_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `version_no` | INT | NOT NULL, DEFAULT 1 |  |
| `current_version` | BOOLEAN | NULL, DEFAULT true | true cho bản hiện hành, NULL cho bản lưu lịch sử. MySQL cho phép nhiều NULL trong khóa duy nhất. |
| `review_note` | TEXT | NULL |  |

Ràng buộc/chỉ mục nhiều cột: UNIQUE(product_id, certification_id, version_no); UNIQUE(product_id, certification_id, current_version); INDEX(product_id, verification_status, expires_at); INDEX(certification_id); INDEX(verified_by).

### Bảng `product_favorite` (model ProductFavorite)

Lượt "thả tim" của người dùng. Mở rộng ngoài ERD báo cáo (chưa có trong Chương 3.4.3).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `user_id` | CHAR(36) | PK, FK → user(user_id) ON DELETE CASCADE, NOT NULL |  |
| `product_id` | CHAR(36) | PK, FK → product(product_id) ON DELETE CASCADE, NOT NULL |  |
| `created_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

Ràng buộc/chỉ mục nhiều cột: PK(user_id, product_id); INDEX(product_id).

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
| `updated_by` | CHAR(36) | FK → user(user_id) ON DELETE SETNULL, NULL |  |
| `effective_from` | TIMESTAMP(0) | NOT NULL |  |
| `effective_to` | TIMESTAMP(0) | NULL |  |

Ràng buộc/chỉ mục nhiều cột: UNIQUE(rule_version, code); INDEX(is_active); INDEX(updated_by).

### Bảng `product_green_evidence` (model ProductGreenEvidence)

Minh chứng cho từng tiêu chí của sản phẩm (FR-13). Chỉ APPROVED, valid_from <= hiện tại < valid_to mới được tính điểm và hiển thị; tác vụ định kỳ chuyển APPROVED quá hạn sang EXPIRED (FR-25).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `evidence_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE CASCADE, NOT NULL |  |
| `criterion_id` | CHAR(36) | FK → green_criterion(criterion_id) ON DELETE RESTRICT, NOT NULL |  |
| `document_url` | TEXT | NULL | Đúng một trong hai: URL tài liệu hoặc tệp tải lên (PDF/JPEG/PNG/WebP, tối đa 5 MiB) — CHECK ở migration. |
| `document_file` | LONGBLOB | NULL |  |
| `document_mime` | VARCHAR(50) | NULL | MIME do server nhận diện từ chữ ký tệp, không lấy từ trình duyệt. |
| `description` | TEXT | NULL |  |
| `source` | VARCHAR(255) | NULL |  |
| `verification_status` | ENUM(PENDING, APPROVED, REJECTED, EXPIRED) | NOT NULL, DEFAULT PENDING |  |
| `submitted_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `valid_from` | DATE | NOT NULL |  |
| `valid_to` | DATE | NOT NULL |  |
| `reviewed_by` | CHAR(36) | FK → user(user_id) ON DELETE SETNULL, NULL |  |
| `reviewed_at` | TIMESTAMP(0) | NULL |  |
| `review_note` | TEXT | NULL |  |
| `verified_score` | TINYINT UNSIGNED | NULL | Điểm 0–100 do Staff chấm khi duyệt. NULL với hồ sơ cũ chưa có điểm cụ thể. |

Ràng buộc/chỉ mục nhiều cột: INDEX(product_id, verification_status, valid_to); INDEX(criterion_id); INDEX(reviewed_by).

### Bảng `green_claim` (model GreenClaim)

Tuyên bố xanh của sản phẩm do Seller gửi; chỉ APPROVED mới hiển thị công khai (chống greenwashing).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `claim_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE CASCADE, NOT NULL |  |
| `submitted_by` | CHAR(36) | FK → user(user_id) ON DELETE RESTRICT, NOT NULL |  |
| `claim_type` | ENUM(RECYCLED, ORGANIC, LOW_CARBON) | NOT NULL |  |
| `claim_title` | VARCHAR(200) | NOT NULL |  |
| `claim_content` | TEXT | NOT NULL |  |
| `evidence_url` | TEXT | NULL | Không bắt buộc; nếu có thì là URL HOẶC tệp tải lên (PDF/JPEG/PNG/WebP) — CHECK ở migration. |
| `evidence_file` | LONGBLOB | NULL |  |
| `evidence_mime` | VARCHAR(50) | NULL |  |
| `status` | ENUM(PENDING, APPROVED, REJECTED, NEEDS_INFO, WITHDRAWN) | NOT NULL, DEFAULT PENDING |  |
| `reviewed_by` | CHAR(36) | FK → user(user_id) ON DELETE SETNULL, NULL |  |
| `review_note` | TEXT | NULL |  |
| `submitted_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `reviewed_at` | TIMESTAMP(0) | NULL |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(product_id, status); INDEX(submitted_by); INDEX(reviewed_by).

### Bảng `green_evaluation` (model GreenEvaluation)

Một lần tính Green Score của sản phẩm; version tăng dần theo sản phẩm. Lần mới nhất là PUBLISHED hoặc INCOMPLETE, các lần trước chuyển SUPERSEDED. score NULL khi INCOMPLETE (thiếu tiêu chí bắt buộc → không công bố). evaluated_by NULL khi do tác vụ định kỳ (hết hạn hồ sơ) tạo ra.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `evaluation_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE CASCADE, NOT NULL |  |
| `evaluated_by` | CHAR(36) | FK → user(user_id) ON DELETE SETNULL, NULL |  |
| `version` | INT | NOT NULL |  |
| `score` | DECIMAL(5,2) | NULL |  |
| `status` | ENUM(PUBLISHED, INCOMPLETE, SUPERSEDED) | NOT NULL |  |
| `explanation` | TEXT | NOT NULL |  |
| `evaluated_at` | TIMESTAMP(0) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

Ràng buộc/chỉ mục nhiều cột: UNIQUE(product_id, version); INDEX(evaluated_by).

### Bảng `green_evaluation_detail` (model GreenEvaluationDetail)

Kết quả từng tiêu chí trong một lần đánh giá; weight_snapshot chụp trọng số tại thời điểm chấm.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `evaluation_id` | CHAR(36) | PK, FK → green_evaluation(evaluation_id) ON DELETE CASCADE, NOT NULL |  |
| `criterion_id` | CHAR(36) | PK, FK → green_criterion(criterion_id) ON DELETE RESTRICT, NOT NULL |  |
| `score` | DECIMAL(5,2) | NOT NULL |  |
| `weight_snapshot` | DECIMAL(5,2) | NOT NULL |  |
| `result` | ENUM(PASS, FAIL, PARTIAL) | NOT NULL |  |
| `explanation` | TEXT | NULL |  |
| `evidence_id` | CHAR(36) | FK → product_green_evidence(evidence_id) ON DELETE SETNULL, NULL |  |

Ràng buộc/chỉ mục nhiều cột: PK(evaluation_id, criterion_id); INDEX(criterion_id); INDEX(evidence_id).

## 3. Giỏ hàng, đơn hàng & bao bì

```mermaid
erDiagram
  cart {
    CHAR_36 cart_id PK
    CHAR_36 user_id FK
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
  user ||--o{ cart : "userId"
  cart ||--o{ cart_item : "cartId"
  product ||--o{ cart_item : "productId"
  user ||--o{ master_order : "userId"
  master_order ||--o{ sub_order : "masterOrderId"
  shop ||--o{ sub_order : "shopId"
  packaging_option |o--o{ sub_order : "packagingOptionId"
  sub_order ||--o{ order_item : "subOrderId"
  product ||--o{ order_item : "productId"
  master_order |o--o{ green_point_transaction : "masterOrderId"
  sub_order |o--o{ green_point_transaction : "subOrderId"
  master_order ||--o{ payment : "masterOrderId"
  sub_order ||--o{ refund : "subOrderId"
  sub_order ||--o{ shipment : "subOrderId"
  sub_order ||--o{ carbon_metric : "subOrderId"
  sub_order ||--o{ order_status_event : "subOrderId"
```

### Bảng `cart` (model Cart)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `cart_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE CASCADE, UNIQUE, NOT NULL |  |

### Bảng `cart_item` (model CartItem)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `cart_item_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `cart_id` | CHAR(36) | FK → cart(cart_id) ON DELETE CASCADE, NOT NULL |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE RESTRICT, NOT NULL |  |
| `quantity` | INT | NOT NULL |  |
| `revision` | INT | NOT NULL, DEFAULT 1 |  |

Ràng buộc/chỉ mục nhiều cột: UNIQUE(cart_id, product_id); INDEX(product_id).

### Bảng `master_order` (model MasterOrder)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `master_order_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE RESTRICT, NOT NULL |  |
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
| `voucher_code` | VARCHAR(32) | NULL |  |
| `voucher_discount` | DECIMAL(16,0) | NOT NULL |  |
| `points_used` | INT | NOT NULL |  |
| `point_discount` | DECIMAL(16,0) | NOT NULL |  |
| `grand_total` | DECIMAL(16,0) | NOT NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `updated_at` | TIMESTAMP(3) | NOT NULL, tự cập nhật khi sửa |  |

Ràng buộc/chỉ mục nhiều cột: UNIQUE(user_id, request_id); INDEX(user_id, created_at).

### Bảng `sub_order` (model SubOrder)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `sub_order_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `master_order_id` | CHAR(36) | FK → master_order(master_order_id) ON DELETE RESTRICT, NOT NULL |  |
| `shop_id` | CHAR(36) | FK → shop(shop_id) ON DELETE RESTRICT, NOT NULL |  |
| `shop_name` | VARCHAR(150) | NOT NULL |  |
| `status` | ENUM(AWAITING_PAYMENT, PROCESSING, READY, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, DELIVERY_FAILED, CANCELLED) | NOT NULL |  |
| `shipping_method` | ENUM(STANDARD, GREEN) | NOT NULL, DEFAULT STANDARD |  |
| `eco_packaging` | BOOLEAN | NOT NULL, DEFAULT false | Bản sao packaging_option.is_eco lúc đặt hàng (giữ cho đơn cũ chưa có packaging_option_id). |
| `packaging_option_id` | CHAR(36) | FK → packaging_option(packaging_option_id) ON DELETE RESTRICT, NULL | Bao bì khách chọn cho đơn con (Eco-Packaging). NULL ở đơn tạo trước khi có bảng packaging_option. |
| `attempt_count` | INT | NOT NULL, DEFAULT 0 | UC-12: số lần giao thất bại; tối đa MAX_DELIVERY_ATTEMPTS (2), hết lượt chỉ còn hủy và hoàn hàng về shop. |
| `subtotal` | DECIMAL(16,0) | NOT NULL |  |
| `shipping_fee` | DECIMAL(16,0) | NOT NULL |  |
| `voucher_discount` | DECIMAL(16,0) | NOT NULL |  |
| `point_discount` | DECIMAL(16,0) | NOT NULL |  |
| `grand_total` | DECIMAL(16,0) | NOT NULL |  |
| `updated_at` | TIMESTAMP(3) | NOT NULL, tự cập nhật khi sửa |  |

Ràng buộc/chỉ mục nhiều cột: UNIQUE(master_order_id, shop_id); INDEX(shop_id, status); INDEX(packaging_option_id).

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
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT, NOT NULL |  |
| `product_id` | CHAR(36) | FK → product(product_id) ON DELETE RESTRICT, NOT NULL |  |
| `product_name` | VARCHAR(150) | NOT NULL |  |
| `image_url` | VARCHAR(500) | NULL |  |
| `unit_price` | DECIMAL(12,0) | NOT NULL |  |
| `quantity` | INT | NOT NULL |  |
| `source_cart_item_id` | CHAR(36) | NULL |  |
| `source_cart_revision` | INT | NULL |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(sub_order_id); INDEX(product_id); INDEX(source_cart_item_id).

## 4. Thanh toán & hoàn tiền

```mermaid
erDiagram
  payment {
    CHAR_36 payment_id PK
    CHAR_36 master_order_id FK
    ENUM method
    ENUM status
    DECIMAL_16_0 amount
    TIMESTAMP_3 expires_at
    TIMESTAMP_3 created_at
    TIMESTAMP_3 resolved_at
    TIMESTAMP_3 cod_reconciled_at
    VARCHAR_15 vnpay_transaction_no UK
  }
  refund {
    CHAR_36 refund_id PK
    CHAR_36 payment_id FK
    CHAR_36 sub_order_id FK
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
  master_order ||--o{ payment : "masterOrderId"
  payment ||--o{ refund : "paymentId"
  sub_order ||--o{ refund : "subOrderId"
  user |o--o{ refund : "requestedById"
  user |o--o{ refund : "processedById"
  payment ||--o{ payment_event : "paymentId"
```

### Bảng `payment` (model Payment)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `payment_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `master_order_id` | CHAR(36) | FK → master_order(master_order_id) ON DELETE RESTRICT, UNIQUE, NOT NULL |  |
| `method` | ENUM(COD, MOCK, VNPAY) | NOT NULL |  |
| `status` | ENUM(PENDING, SUCCEEDED, FAILED, EXPIRED, CANCELLED, PENDING_MANUAL_RECONCILIATION) | NOT NULL |  |
| `amount` | DECIMAL(16,0) | NOT NULL |  |
| `expires_at` | TIMESTAMP(3) | NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `resolved_at` | TIMESTAMP(3) | NULL |  |
| `cod_reconciled_at` | TIMESTAMP(3) | NULL |  |
| `vnpay_transaction_no` | VARCHAR(15) | UNIQUE, NULL |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(status, expires_at).

### Bảng `refund` (model Refund)

Hoàn tiền cho đơn con đã thanh toán online (MOCK/VNPAY SUCCEEDED) rồi bị hủy (UC-07, UC-19). Chế độ demo: Admin bấm xác nhận đã hoàn → COMPLETED; hệ thống KHÔNG gọi API hoàn tiền của cổng thật. Đơn COD bị hủy không sinh refund (chưa thu tiền) mà giảm payment.amount phải thu.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `refund_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `payment_id` | CHAR(36) | FK → payment(payment_id) ON DELETE RESTRICT, NOT NULL |  |
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT, UNIQUE, NOT NULL |  |
| `amount` | DECIMAL(16,0) | NOT NULL |  |
| `status` | ENUM(PENDING, COMPLETED) | NOT NULL, DEFAULT PENDING |  |
| `reason` | VARCHAR(500) | NOT NULL |  |
| `requested_by` | CHAR(36) | FK → user(user_id) ON DELETE SETNULL, NULL |  |
| `processed_by` | CHAR(36) | FK → user(user_id) ON DELETE SETNULL, NULL |  |
| `process_note` | VARCHAR(255) | NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |
| `processed_at` | TIMESTAMP(3) | NULL |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(payment_id); INDEX(status, created_at); INDEX(requested_by); INDEX(processed_by).

### Bảng `payment_event` (model PaymentEvent)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `payment_event_id` | INT | PK, NOT NULL, DEFAULT AUTO_INCREMENT |  |
| `payment_id` | CHAR(36) | FK → payment(payment_id) ON DELETE RESTRICT, NOT NULL |  |
| `status` | ENUM(PENDING, SUCCEEDED, FAILED, EXPIRED, CANCELLED, PENDING_MANUAL_RECONCILIATION) | NOT NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(payment_id, payment_event_id).

## 5. Vận chuyển & Carbon

```mermaid
erDiagram
  shipment {
    CHAR_36 shipment_id PK
    CHAR_36 sub_order_id FK
    VARCHAR_80 tracking_code UK
    ENUM provider
    ENUM dispatch_status
    TIMESTAMP_3 dispatch_started_at
    TIMESTAMP_3 provider_status_at
    TIMESTAMP_3 created_at
  }
  carbon_metric {
    CHAR_36 carbon_metric_id PK
    CHAR_36 sub_order_id FK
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
  sub_order ||--o{ shipment : "subOrderId"
  sub_order ||--o{ carbon_metric : "subOrderId"
  sub_order ||--o{ order_status_event : "subOrderId"
  user |o--o{ order_status_event : "actorUserId"
```

### Bảng `shipment` (model Shipment)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `shipment_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT, UNIQUE, NOT NULL |  |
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
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT, UNIQUE, NOT NULL |  |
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

Ràng buộc/chỉ mục nhiều cột: INDEX(created_at).

### Bảng `order_status_event` (model OrderStatusEvent)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `order_status_event_id` | INT | PK, NOT NULL, DEFAULT AUTO_INCREMENT |  |
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT, NOT NULL |  |
| `actor_user_id` | CHAR(36) | FK → user(user_id) ON DELETE SETNULL, NULL |  |
| `status` | ENUM(AWAITING_PAYMENT, PROCESSING, READY, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, DELIVERY_FAILED, CANCELLED) | NOT NULL |  |
| `source` | ENUM(SELLER, SIMULATION, MANUAL, AHAMOVE, CUSTOMER) | NULL |  |
| `note` | VARCHAR(500) | NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(sub_order_id, order_status_event_id); INDEX(actor_user_id).

## 6. Green Coins

```mermaid
erDiagram
  green_point_account {
    CHAR_36 account_id PK
    CHAR_36 user_id FK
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
  user ||--o{ green_point_account : "userId"
  user |o--o{ green_point_rule : "updatedById"
  green_point_account ||--o{ green_point_transaction : "accountId"
  master_order |o--o{ green_point_transaction : "masterOrderId"
  sub_order |o--o{ green_point_transaction : "subOrderId"
  green_point_rule |o--o{ green_point_transaction : "ruleId"
```

### Bảng `green_point_account` (model GreenPointAccount)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `account_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `user_id` | CHAR(36) | FK → user(user_id) ON DELETE CASCADE, UNIQUE, NOT NULL |  |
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
| `updated_by` | CHAR(36) | FK → user(user_id) ON DELETE SETNULL, NULL |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(is_active); INDEX(updated_by).

### Bảng `green_point_transaction` (model GreenPointTransaction)

Sổ cái điểm: mỗi lần số dư đổi có đúng một dòng. idempotency_key UNIQUE (vd. earn:{subOrderId}, spend:{masterOrderId}) chặn cộng/trừ trùng khi webhook hoặc thao tác bị lặp lại.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `transaction_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `account_id` | CHAR(36) | FK → green_point_account(account_id) ON DELETE CASCADE, NOT NULL |  |
| `type` | ENUM(EARN, SPEND, REFUND, REVOKE, ADJUST) | NOT NULL |  |
| `points` | INT | NOT NULL | Số điểm có dấu: dương = cộng, âm = trừ (CHECK points <> 0 ở migration). |
| `balance_after` | BIGINT | NOT NULL |  |
| `idempotency_key` | VARCHAR(100) | UNIQUE, NOT NULL |  |
| `master_order_id` | CHAR(36) | FK → master_order(master_order_id) ON DELETE RESTRICT, NULL |  |
| `sub_order_id` | CHAR(36) | FK → sub_order(sub_order_id) ON DELETE RESTRICT, NULL |  |
| `rule_id` | CHAR(36) | FK → green_point_rule(rule_id) ON DELETE RESTRICT, NULL |  |
| `note` | VARCHAR(255) | NULL |  |
| `created_at` | TIMESTAMP(3) | NOT NULL, DEFAULT CURRENT_TIMESTAMP |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(account_id, created_at); INDEX(type, created_at); INDEX(master_order_id); INDEX(sub_order_id); INDEX(rule_id).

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
  }
```

### Bảng `promotion` (model Promotion)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
|---|---|---|---|
| `promotion_id` | CHAR(36) | PK, NOT NULL, DEFAULT UUID (ứng dụng) |  |
| `code` | VARCHAR(32) | UNIQUE, NOT NULL |  |
| `name` | VARCHAR(150) | NOT NULL |  |
| `type` | ENUM(FIXED, PERCENT) | NOT NULL |  |
| `value` | DECIMAL(12,0) | NOT NULL |  |
| `min_subtotal` | DECIMAL(16,0) | NOT NULL, DEFAULT 0 |  |
| `max_discount` | DECIMAL(12,0) | NULL |  |
| `starts_at` | DATETIME(3) | NOT NULL |  |
| `ends_at` | DATETIME(3) | NOT NULL |  |
| `active` | BOOLEAN | NOT NULL, DEFAULT true |  |

Ràng buộc/chỉ mục nhiều cột: INDEX(active, starts_at, ends_at).

CHECK constraint (Prisma không biểu diễn) nằm trong các tệp `backend/prisma/migrations/*/migration.sql`.
