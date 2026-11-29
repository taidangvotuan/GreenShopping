-- Tuần 1 — lọc sản phẩm + thả tim. Bổ sung Category, ProductImage, Certification, ProductCertification,
-- ProductFavorite và chuẩn hóa trạng thái Shop/Product theo từ điển dữ liệu Chương 3.4.3.
-- Khởi tạo bằng `prisma migrate diff`, sau đó SỬA TAY: bản diff gốc chỉ DROP cột cũ (mất trạng thái và ảnh)
-- và thêm `shop.slug` NOT NULL UNIQUE (lỗi khi bảng đã có dữ liệu). Chuyển dữ liệu cũ TRƯỚC khi xóa cột:
--   shop.active                       → shop.status    (true → ACTIVE, false → SUSPENDED)
--   product.active                    → product.status (true → ACTIVE, false → HIDDEN)
--   product.image_url, .image_gallery → product_image  (ảnh chính sort_order 0, gallery 1, 2, ...)
--   shop.slug (bắt buộc)              → tạm 'shop-<shop_id>'; seed ghi slug đọc được cho shop mẫu.
-- Tên index/khóa ngoại giữ đúng tên Prisma sinh ra → `prisma migrate diff` sau khi chạy phải rỗng.

-- ---------------------------------------------------------------------------------------------
-- 1) Bảng mới
-- ---------------------------------------------------------------------------------------------
-- CreateTable
CREATE TABLE `category` (
    `category_id` CHAR(36) NOT NULL,
    `parent_id` CHAR(36) NULL,
    `name` VARCHAR(150) NOT NULL,
    `slug` VARCHAR(180) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',

    UNIQUE INDEX `category_slug_key`(`slug`),
    INDEX `category_parent_id_idx`(`parent_id`),
    PRIMARY KEY (`category_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_image` (
    `image_id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `image_url` VARCHAR(500) NOT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `product_image_product_id_sort_order_key`(`product_id`, `sort_order`),
    PRIMARY KEY (`image_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `certification` (
    `certification_id` CHAR(36) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `issuer` VARCHAR(200) NOT NULL,
    `standard_code` VARCHAR(100) NULL,
    `description` TEXT NULL,

    PRIMARY KEY (`certification_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_certification` (
    `product_certification_id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `certification_id` CHAR(36) NOT NULL,
    `certificate_number` VARCHAR(150) NOT NULL,
    `issued_at` DATE NOT NULL,
    `expires_at` DATE NOT NULL,
    `document_url` TEXT NOT NULL,
    `verification_status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
    `verified_by` CHAR(36) NULL,
    `verified_at` TIMESTAMP(0) NULL,
    `submitted_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `version_no` INTEGER NOT NULL DEFAULT 1,
    `review_note` TEXT NULL,

    INDEX `product_certification_product_id_verification_status_expires_idx`(`product_id`, `verification_status`, `expires_at`),
    INDEX `product_certification_certification_id_idx`(`certification_id`),
    INDEX `product_certification_verified_by_idx`(`verified_by`),
    UNIQUE INDEX `product_certification_product_id_certification_id_version_no_key`(`product_id`, `certification_id`, `version_no`),
    PRIMARY KEY (`product_certification_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_favorite` (
    `user_id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `product_favorite_product_id_idx`(`product_id`),
    PRIMARY KEY (`user_id`, `product_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------------------------
-- 2) Shop: thêm cột ERD, chuyển `active` → `status`, điền slug tạm cho shop đã có
-- ---------------------------------------------------------------------------------------------
ALTER TABLE `shop`
    ADD COLUMN `slug` VARCHAR(220) NULL,
    ADD COLUMN `description` TEXT NULL,
    ADD COLUMN `logo_url` TEXT NULL,
    ADD COLUMN `brand_color` VARCHAR(7) NULL,
    ADD COLUMN `status` ENUM('PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    ADD COLUMN `rating` DECIMAL(3, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `verified_at` TIMESTAMP(0) NULL,
    ADD COLUMN `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0);

UPDATE `shop`
SET `slug`   = CONCAT('shop-', `shop_id`),
    `status` = IF(`active`, 'ACTIVE', 'SUSPENDED');

ALTER TABLE `shop`
    MODIFY `slug` VARCHAR(220) NOT NULL,
    DROP COLUMN `active`;

-- CreateIndex
CREATE UNIQUE INDEX `shop_slug_key` ON `shop`(`slug`);

-- CreateIndex
CREATE INDEX `shop_status_idx` ON `shop`(`status`);

-- ---------------------------------------------------------------------------------------------
-- 3) Product: thêm cột ERD + favorite_count, chuyển `active` → `status`, ảnh → product_image
-- ---------------------------------------------------------------------------------------------
ALTER TABLE `product`
    ADD COLUMN `category_id` CHAR(36) NULL,
    ADD COLUMN `status` ENUM('DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'HIDDEN', 'SUSPENDED') NOT NULL DEFAULT 'DRAFT',
    ADD COLUMN `green_score` DECIMAL(5, 2) NULL,
    ADD COLUMN `green_evaluation_status` ENUM('PUBLISHED', 'INCOMPLETE', 'SUPERSEDED') NULL,
    ADD COLUMN `suspended_reason` TEXT NULL,
    ADD COLUMN `favorite_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0);

UPDATE `product` SET `status` = IF(`active`, 'ACTIVE', 'HIDDEN');

-- Ảnh chính cũ → sort_order 0
INSERT INTO `product_image` (`image_id`, `product_id`, `image_url`, `sort_order`)
SELECT UUID(), `product_id`, `image_url`, 0
FROM `product`
WHERE `image_url` IS NOT NULL AND `image_url` <> '';

-- Gallery JSON (mảng URL) → sort_order 1, 2, ... theo thứ tự trong mảng
INSERT INTO `product_image` (`image_id`, `product_id`, `image_url`, `sort_order`)
SELECT UUID(), p.`product_id`, g.`url`, g.`position`
FROM `product` AS p,
     JSON_TABLE(p.`image_gallery`, '$[*]' COLUMNS (
         `position` FOR ORDINALITY,
         `url` VARCHAR(500) PATH '$'
     )) AS g
WHERE JSON_TYPE(p.`image_gallery`) = 'ARRAY' AND g.`url` IS NOT NULL AND g.`url` <> '';

ALTER TABLE `product`
    DROP COLUMN `active`,
    DROP COLUMN `image_url`,
    DROP COLUMN `image_gallery`;

-- CreateIndex
CREATE INDEX `product_category_id_idx` ON `product`(`category_id`);

-- CreateIndex
CREATE INDEX `product_status_created_at_idx` ON `product`(`status`, `created_at`);

-- ---------------------------------------------------------------------------------------------
-- 4) Khóa ngoại
-- ---------------------------------------------------------------------------------------------
-- AddForeignKey
ALTER TABLE `category` ADD CONSTRAINT `category_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `category`(`category_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product` ADD CONSTRAINT `product_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `category`(`category_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_image` ADD CONSTRAINT `product_image_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `product`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_certification` ADD CONSTRAINT `product_certification_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `product`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_certification` ADD CONSTRAINT `product_certification_certification_id_fkey` FOREIGN KEY (`certification_id`) REFERENCES `certification`(`certification_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_certification` ADD CONSTRAINT `product_certification_verified_by_fkey` FOREIGN KEY (`verified_by`) REFERENCES `user`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_favorite` ADD CONSTRAINT `product_favorite_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_favorite` ADD CONSTRAINT `product_favorite_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `product`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- 5) CHECK theo ERD (Prisma không biểu diễn CHECK; cùng cách với 20261125120000_commerce_check_constraints).
--    favorite_count >= 0 là chốt chặn cuối cho "bỏ tim không làm bộ đếm âm".
-- ---------------------------------------------------------------------------------------------
ALTER TABLE `shop`
    ADD CONSTRAINT `chk_shop_rating_range` CHECK (`rating` BETWEEN 0 AND 5),
    ADD CONSTRAINT `chk_shop_brand_color_hex` CHECK (`brand_color` IS NULL OR `brand_color` REGEXP '^#[0-9A-Fa-f]{6}$');

ALTER TABLE `product`
    ADD CONSTRAINT `chk_product_green_score_range` CHECK (`green_score` IS NULL OR `green_score` BETWEEN 0 AND 100),
    ADD CONSTRAINT `chk_product_favorite_count_non_negative` CHECK (`favorite_count` >= 0);

ALTER TABLE `product_image`
    ADD CONSTRAINT `chk_product_image_sort_order_non_negative` CHECK (`sort_order` >= 0);

ALTER TABLE `product_certification`
    ADD CONSTRAINT `chk_product_certification_version_positive` CHECK (`version_no` > 0),
    ADD CONSTRAINT `chk_product_certification_period` CHECK (`expires_at` > `issued_at`);
