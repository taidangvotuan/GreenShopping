-- Day 1 nước rút (09/12/2026) — mở đường CSDL cho các luồng "xanh" còn thiếu code backend:
--   packaging_option        — Eco-Packaging bản tối giản (thay bảng order_packaging của ERD ban đầu bằng FK trên sub_order);
--   carbon_metric           — ảnh chụp CO2e từng đơn con lúc đặt hàng (Carbon Footprint);
--   green_point_rule        — quy tắc tích điểm có phiên bản (UC-08);
--   green_point_transaction — sổ cái điểm, idempotency_key UNIQUE chống cộng/trừ trùng;
--   refund                  — hoàn tiền đơn con đã trả online rồi bị hủy (UC-07, UC-19);
--   sub_order.packaging_option_id, sub_order.attempt_count (UC-12: tối đa 2 lần giao thất bại);
--   shop.province           — tỉnh gửi hàng để ước lượng quãng đường khi tính CO2e;
--   order_status_event.source thêm CUSTOMER (khách tự hủy đơn con).
-- Phần DDL sinh bằng `prisma migrate diff --from-config-datasource --to-schema prisma/schema --script`;
-- CHECK, dữ liệu tham chiếu và số dư đầu kỳ viết tay (Prisma không biểu diễn CHECK).

-- ---------------------------------------------------------------------------------------------
-- 1) DDL (prisma migrate diff)
-- ---------------------------------------------------------------------------------------------
-- AlterTable
ALTER TABLE `order_status_event` MODIFY `source` ENUM('SELLER', 'SIMULATION', 'MANUAL', 'AHAMOVE', 'CUSTOMER') NULL;

-- AlterTable
ALTER TABLE `shop` ADD COLUMN `province` VARCHAR(100) NULL;

-- AlterTable
ALTER TABLE `sub_order` ADD COLUMN `attempt_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `packaging_option_id` CHAR(36) NULL;

-- CreateTable
CREATE TABLE `packaging_option` (
    `packaging_option_id` CHAR(36) NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(255) NULL,
    `emission_g_co2e` INTEGER UNSIGNED NOT NULL,
    `is_eco` BOOLEAN NOT NULL DEFAULT false,
    `is_default` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `packaging_option_code_key`(`code`),
    PRIMARY KEY (`packaging_option_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `green_point_rule` (
    `rule_id` CHAR(36) NOT NULL,
    `version` INTEGER NOT NULL,
    `vnd_per_point` INTEGER NOT NULL,
    `green_multiplier_pct` INTEGER NOT NULL,
    `eco_packaging_bonus` INTEGER NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `effective_from` TIMESTAMP(0) NOT NULL,
    `effective_to` TIMESTAMP(0) NULL,
    `updated_by` CHAR(36) NULL,

    UNIQUE INDEX `green_point_rule_version_key`(`version`),
    INDEX `green_point_rule_is_active_idx`(`is_active`),
    INDEX `green_point_rule_updated_by_idx`(`updated_by`),
    PRIMARY KEY (`rule_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `green_point_transaction` (
    `transaction_id` CHAR(36) NOT NULL,
    `account_id` CHAR(36) NOT NULL,
    `type` ENUM('EARN', 'SPEND', 'REFUND', 'REVOKE', 'ADJUST') NOT NULL,
    `points` INTEGER NOT NULL,
    `balance_after` BIGINT NOT NULL,
    `idempotency_key` VARCHAR(100) NOT NULL,
    `master_order_id` CHAR(36) NULL,
    `sub_order_id` CHAR(36) NULL,
    `rule_id` CHAR(36) NULL,
    `note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `green_point_transaction_idempotency_key_key`(`idempotency_key`),
    INDEX `green_point_transaction_account_id_created_at_idx`(`account_id`, `created_at`),
    INDEX `green_point_transaction_type_created_at_idx`(`type`, `created_at`),
    INDEX `green_point_transaction_master_order_id_idx`(`master_order_id`),
    INDEX `green_point_transaction_sub_order_id_idx`(`sub_order_id`),
    INDEX `green_point_transaction_rule_id_idx`(`rule_id`),
    PRIMARY KEY (`transaction_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `refund` (
    `refund_id` CHAR(36) NOT NULL,
    `payment_id` CHAR(36) NOT NULL,
    `sub_order_id` CHAR(36) NOT NULL,
    `amount` DECIMAL(16, 0) NOT NULL,
    `status` ENUM('PENDING', 'COMPLETED') NOT NULL DEFAULT 'PENDING',
    `reason` VARCHAR(500) NOT NULL,
    `requested_by` CHAR(36) NULL,
    `processed_by` CHAR(36) NULL,
    `process_note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `processed_at` TIMESTAMP(3) NULL,

    UNIQUE INDEX `refund_sub_order_id_key`(`sub_order_id`),
    INDEX `refund_payment_id_idx`(`payment_id`),
    INDEX `refund_status_created_at_idx`(`status`, `created_at`),
    INDEX `refund_requested_by_idx`(`requested_by`),
    INDEX `refund_processed_by_idx`(`processed_by`),
    PRIMARY KEY (`refund_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `carbon_metric` (
    `carbon_metric_id` CHAR(36) NOT NULL,
    `sub_order_id` CHAR(36) NOT NULL,
    `shipping_method` ENUM('STANDARD', 'GREEN') NOT NULL,
    `packaging_code` VARCHAR(30) NOT NULL,
    `weight_grams` INTEGER UNSIGNED NOT NULL,
    `weight_estimated` BOOLEAN NOT NULL,
    `distance_band` ENUM('SAME_PROVINCE', 'SAME_REGION', 'OTHER_REGION') NOT NULL,
    `distance_km` INTEGER UNSIGNED NOT NULL,
    `shipping_g_co2e` INTEGER UNSIGNED NOT NULL,
    `packaging_g_co2e` INTEGER UNSIGNED NOT NULL,
    `total_g_co2e` INTEGER UNSIGNED NOT NULL,
    `baseline_g_co2e` INTEGER UNSIGNED NOT NULL,
    `saved_g_co2e` INTEGER NOT NULL,
    `factor_version` VARCHAR(30) NOT NULL,
    `created_at` TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `carbon_metric_sub_order_id_key`(`sub_order_id`),
    INDEX `carbon_metric_created_at_idx`(`created_at`),
    PRIMARY KEY (`carbon_metric_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `sub_order_packaging_option_id_idx` ON `sub_order`(`packaging_option_id`);

-- AddForeignKey
ALTER TABLE `sub_order` ADD CONSTRAINT `sub_order_packaging_option_id_fkey` FOREIGN KEY (`packaging_option_id`) REFERENCES `packaging_option`(`packaging_option_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_point_rule` ADD CONSTRAINT `green_point_rule_updated_by_fkey` FOREIGN KEY (`updated_by`) REFERENCES `user`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_point_transaction` ADD CONSTRAINT `green_point_transaction_account_id_fkey` FOREIGN KEY (`account_id`) REFERENCES `green_point_account`(`account_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_point_transaction` ADD CONSTRAINT `green_point_transaction_master_order_id_fkey` FOREIGN KEY (`master_order_id`) REFERENCES `master_order`(`master_order_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_point_transaction` ADD CONSTRAINT `green_point_transaction_sub_order_id_fkey` FOREIGN KEY (`sub_order_id`) REFERENCES `sub_order`(`sub_order_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_point_transaction` ADD CONSTRAINT `green_point_transaction_rule_id_fkey` FOREIGN KEY (`rule_id`) REFERENCES `green_point_rule`(`rule_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refund` ADD CONSTRAINT `refund_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment`(`payment_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refund` ADD CONSTRAINT `refund_sub_order_id_fkey` FOREIGN KEY (`sub_order_id`) REFERENCES `sub_order`(`sub_order_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refund` ADD CONSTRAINT `refund_requested_by_fkey` FOREIGN KEY (`requested_by`) REFERENCES `user`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refund` ADD CONSTRAINT `refund_processed_by_fkey` FOREIGN KEY (`processed_by`) REFERENCES `user`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `carbon_metric` ADD CONSTRAINT `carbon_metric_sub_order_id_fkey` FOREIGN KEY (`sub_order_id`) REFERENCES `sub_order`(`sub_order_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- 2) CHECK (viết tay — MySQL 8.0.16+ mới thực thi)
-- ---------------------------------------------------------------------------------------------
ALTER TABLE `sub_order`
    ADD CONSTRAINT `chk_sub_order_attempt_count` CHECK (`attempt_count` BETWEEN 0 AND 2);

ALTER TABLE `green_point_rule`
    ADD CONSTRAINT `chk_green_point_rule_values` CHECK (
        `version` > 0
        AND `vnd_per_point` > 0
        AND `green_multiplier_pct` BETWEEN 100 AND 500
        AND `eco_packaging_bonus` BETWEEN 0 AND 1000
    );

ALTER TABLE `green_point_transaction`
    ADD CONSTRAINT `chk_green_point_transaction_points_non_zero` CHECK (`points` <> 0),
    ADD CONSTRAINT `chk_green_point_transaction_balance_non_negative` CHECK (`balance_after` >= 0);

ALTER TABLE `refund`
    ADD CONSTRAINT `chk_refund_amount_positive` CHECK (`amount` > 0);

ALTER TABLE `carbon_metric`
    ADD CONSTRAINT `chk_carbon_metric_totals` CHECK (
        `total_g_co2e` = `shipping_g_co2e` + `packaging_g_co2e`
        AND `saved_g_co2e` = CAST(`baseline_g_co2e` AS SIGNED) - CAST(`total_g_co2e` AS SIGNED)
    );

-- ---------------------------------------------------------------------------------------------
-- 3) Dữ liệu tham chiếu — id cố định để seed upsert theo mã, không tạo trùng.
--    Hệ số bao bì là GIÁ TRỊ MINH HỌA (khối lượng vật liệu × hệ số vật liệu), xem
--    src/modules/shipment-carbon/carbon/carbon-factors.ts và docs/report/HE_SO_CARBON.md.
-- ---------------------------------------------------------------------------------------------
INSERT INTO `packaging_option`
    (`packaging_option_id`, `code`, `name`, `description`, `emission_g_co2e`, `is_eco`, `is_default`, `is_active`, `sort_order`)
VALUES
    ('58747e91-2bc8-4469-9c54-3d6311cfcb36', 'STANDARD_BOX', 'Hộp carton mới, chèn nilon/xốp',
     'Đóng gói thông thường: hộp carton mới kèm túi nilon hoặc xốp chống sốc.', 170, false, true, true, 1),
    ('9e27108b-6db1-45be-9556-6459b22a8abf', 'RECYCLED_PAPER', 'Hộp giấy tái chế, chèn giấy vụn',
     'Không dùng nhựa: hộp carton tái chế, chèn bằng giấy vụn.', 70, true, false, true, 2),
    ('6d96bbe4-f3d6-42fa-bbe4-8e07b68997e0', 'REUSABLE_BAG', 'Túi giao hàng tái sử dụng',
     'Túi bền dùng nhiều lần; phát thải chế tạo chia đều cho khoảng 20 lượt giao.', 25, true, false, true, 3);

-- Quy tắc tích điểm v1: 1 điểm / 10.000 ₫ tiền hàng thực trả, ×1,5 khi giao GREEN, +5 điểm khi chọn bao bì xanh.
INSERT INTO `green_point_rule`
    (`rule_id`, `version`, `vnd_per_point`, `green_multiplier_pct`, `eco_packaging_bonus`, `is_active`, `effective_from`)
VALUES
    ('345681f7-06e9-4cd1-b4c1-5553f1dada14', 1, 10000, 150, 5, true, CURRENT_TIMESTAMP(0));

-- ---------------------------------------------------------------------------------------------
-- 4) Số dư đầu kỳ: mỗi tài khoản đang có điểm nhận một bút toán ADJUST để tổng sổ cái = balance.
--    Đơn con cũ giữ packaging_option_id = NULL (đơn tạo trước khi có bảng bao bì).
-- ---------------------------------------------------------------------------------------------
INSERT INTO `green_point_transaction`
    (`transaction_id`, `account_id`, `type`, `points`, `balance_after`, `idempotency_key`, `note`, `created_at`)
SELECT UUID(), `account_id`, 'ADJUST', CAST(`balance` AS SIGNED), `balance`, CONCAT('opening:', `account_id`),
       'Số dư đầu kỳ khi bật sổ cái điểm', CURRENT_TIMESTAMP(3)
FROM `green_point_account`
WHERE `balance` > 0;
