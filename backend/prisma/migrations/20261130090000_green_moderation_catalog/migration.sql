-- Phase 1 — Kiểm duyệt thông tin xanh & quản lý danh mục (UC-09, UC-10, UC-11, UC-15, UC-20, UC-22).
-- Thêm 5 bảng ERD còn thiếu: green_criterion (3.43), product_green_evidence (3.44), green_claim (3.70),
-- green_evaluation (3.42), green_evaluation_detail (3.69) và bổ sung cột cho bảng đã có:
--   certification.is_active  — UC-20 "ngưng sử dụng" loại chứng nhận (không xóa loại đang được tham chiếu);
--   certification UNIQUE(name), UNIQUE(standard_code) — UC-20 "tên/mã chuẩn trùng";
--   shop.review_note         — UC-15 lý do từ chối hồ sơ mở shop, Seller xem để sửa và gửi lại.
-- Lệch có chủ đích so với ERD (ghi rõ trong schema): green_criterion.code là mã ổn định giữa các rule_version để
-- minh chứng khớp tiêu chí khi Admin đổi bộ tiêu chí; green_evaluation.score NULL khi INCOMPLETE (mô tả Bảng 3.42).
-- Phần DDL sinh bằng `prisma migrate diff` (tên index/khóa ngoại giữ nguyên → diff sau khi chạy phải rỗng);
-- phần CHECK viết tay vì Prisma không biểu diễn CHECK (cùng cách với các migration trước).
-- Kiểm tra trước khi chạy (đều phải trả 0 dòng, nếu không ALTER ... CHECK sẽ thất bại):
--   SELECT * FROM `product` WHERE `status` = 'SUSPENDED' AND (`suspended_reason` IS NULL OR TRIM(`suspended_reason`) = '');
--   SELECT * FROM `product_certification` WHERE `verification_status` = 'REJECTED' AND (`review_note` IS NULL OR TRIM(`review_note`) = '');
--   SELECT `name` FROM `certification` GROUP BY `name` HAVING COUNT(*) > 1;
--   SELECT `standard_code` FROM `certification` WHERE `standard_code` IS NOT NULL GROUP BY `standard_code` HAVING COUNT(*) > 1;

-- ---------------------------------------------------------------------------------------------
-- 1) DDL (prisma migrate diff)
-- ---------------------------------------------------------------------------------------------
-- AlterTable
ALTER TABLE `certification` ADD COLUMN `is_active` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `shop` ADD COLUMN `review_note` TEXT NULL;

-- CreateTable
CREATE TABLE `green_criterion` (
    `criterion_id` CHAR(36) NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `description` TEXT NULL,
    `weight` DECIMAL(5, 2) NOT NULL,
    `scoring_rule` JSON NOT NULL,
    `is_required` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `rule_version` INTEGER NOT NULL DEFAULT 1,
    `updated_by` CHAR(36) NULL,
    `effective_from` TIMESTAMP(0) NOT NULL,
    `effective_to` TIMESTAMP(0) NULL,

    INDEX `green_criterion_is_active_idx`(`is_active`),
    INDEX `green_criterion_updated_by_idx`(`updated_by`),
    UNIQUE INDEX `green_criterion_rule_version_code_key`(`rule_version`, `code`),
    PRIMARY KEY (`criterion_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_green_evidence` (
    `evidence_id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `criterion_id` CHAR(36) NOT NULL,
    `document_url` TEXT NOT NULL,
    `description` TEXT NULL,
    `source` VARCHAR(255) NULL,
    `verification_status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
    `submitted_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `valid_from` DATE NOT NULL,
    `valid_to` DATE NOT NULL,
    `reviewed_by` CHAR(36) NULL,
    `reviewed_at` TIMESTAMP(0) NULL,
    `review_note` TEXT NULL,

    INDEX `product_green_evidence_product_id_verification_status_valid__idx`(`product_id`, `verification_status`, `valid_to`),
    INDEX `product_green_evidence_criterion_id_idx`(`criterion_id`),
    INDEX `product_green_evidence_reviewed_by_idx`(`reviewed_by`),
    PRIMARY KEY (`evidence_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `green_claim` (
    `claim_id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `submitted_by` CHAR(36) NOT NULL,
    `claim_type` ENUM('RECYCLED', 'ORGANIC', 'LOW_CARBON') NOT NULL,
    `claim_title` VARCHAR(200) NOT NULL,
    `claim_content` TEXT NOT NULL,
    `evidence_url` TEXT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'NEEDS_INFO', 'WITHDRAWN') NOT NULL DEFAULT 'PENDING',
    `reviewed_by` CHAR(36) NULL,
    `review_note` TEXT NULL,
    `submitted_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `reviewed_at` TIMESTAMP(0) NULL,

    INDEX `green_claim_product_id_status_idx`(`product_id`, `status`),
    INDEX `green_claim_submitted_by_idx`(`submitted_by`),
    INDEX `green_claim_reviewed_by_idx`(`reviewed_by`),
    PRIMARY KEY (`claim_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `green_evaluation` (
    `evaluation_id` CHAR(36) NOT NULL,
    `product_id` CHAR(36) NOT NULL,
    `evaluated_by` CHAR(36) NULL,
    `version` INTEGER NOT NULL,
    `score` DECIMAL(5, 2) NULL,
    `status` ENUM('PUBLISHED', 'INCOMPLETE', 'SUPERSEDED') NOT NULL,
    `explanation` TEXT NOT NULL,
    `evaluated_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `green_evaluation_evaluated_by_idx`(`evaluated_by`),
    UNIQUE INDEX `green_evaluation_product_id_version_key`(`product_id`, `version`),
    PRIMARY KEY (`evaluation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `green_evaluation_detail` (
    `evaluation_id` CHAR(36) NOT NULL,
    `criterion_id` CHAR(36) NOT NULL,
    `score` DECIMAL(5, 2) NOT NULL,
    `weight_snapshot` DECIMAL(5, 2) NOT NULL,
    `result` ENUM('PASS', 'FAIL', 'PARTIAL') NOT NULL,
    `explanation` TEXT NULL,
    `evidence_id` CHAR(36) NULL,

    INDEX `green_evaluation_detail_criterion_id_idx`(`criterion_id`),
    INDEX `green_evaluation_detail_evidence_id_idx`(`evidence_id`),
    PRIMARY KEY (`evaluation_id`, `criterion_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `certification_name_key` ON `certification`(`name`);

-- CreateIndex
CREATE UNIQUE INDEX `certification_standard_code_key` ON `certification`(`standard_code`);

-- AddForeignKey
ALTER TABLE `green_criterion` ADD CONSTRAINT `green_criterion_updated_by_fkey` FOREIGN KEY (`updated_by`) REFERENCES `user`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_green_evidence` ADD CONSTRAINT `product_green_evidence_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `product`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_green_evidence` ADD CONSTRAINT `product_green_evidence_criterion_id_fkey` FOREIGN KEY (`criterion_id`) REFERENCES `green_criterion`(`criterion_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_green_evidence` ADD CONSTRAINT `product_green_evidence_reviewed_by_fkey` FOREIGN KEY (`reviewed_by`) REFERENCES `user`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_claim` ADD CONSTRAINT `green_claim_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `product`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_claim` ADD CONSTRAINT `green_claim_submitted_by_fkey` FOREIGN KEY (`submitted_by`) REFERENCES `user`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_claim` ADD CONSTRAINT `green_claim_reviewed_by_fkey` FOREIGN KEY (`reviewed_by`) REFERENCES `user`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_evaluation` ADD CONSTRAINT `green_evaluation_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `product`(`product_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_evaluation` ADD CONSTRAINT `green_evaluation_evaluated_by_fkey` FOREIGN KEY (`evaluated_by`) REFERENCES `user`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_evaluation_detail` ADD CONSTRAINT `green_evaluation_detail_evaluation_id_fkey` FOREIGN KEY (`evaluation_id`) REFERENCES `green_evaluation`(`evaluation_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_evaluation_detail` ADD CONSTRAINT `green_evaluation_detail_criterion_id_fkey` FOREIGN KEY (`criterion_id`) REFERENCES `green_criterion`(`criterion_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `green_evaluation_detail` ADD CONSTRAINT `green_evaluation_detail_evidence_id_fkey` FOREIGN KEY (`evidence_id`) REFERENCES `product_green_evidence`(`evidence_id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------------------------
-- 2) CHECK theo ERD (MySQL 8.0.16+ mới thực thi CHECK)
-- ---------------------------------------------------------------------------------------------
-- Bảng 3.43: 0 < weight <= 100 (tổng = 100 của bộ đang áp dụng kiểm ở tầng ứng dụng); rule_version > 0;
-- dòng đang áp dụng không có effective_to, dòng đã đóng phải có effective_to (khớp cách đóng phiên bản).
ALTER TABLE `green_criterion`
    ADD CONSTRAINT `chk_green_criterion_weight_range` CHECK (`weight` > 0 AND `weight` <= 100),
    ADD CONSTRAINT `chk_green_criterion_rule_version_positive` CHECK (`rule_version` > 0),
    ADD CONSTRAINT `chk_green_criterion_scoring_rule_object` CHECK (JSON_TYPE(`scoring_rule`) = 'OBJECT'),
    ADD CONSTRAINT `chk_green_criterion_effective_period` CHECK (`effective_to` IS NULL OR `effective_to` >= `effective_from`),
    ADD CONSTRAINT `chk_green_criterion_active_open_ended` CHECK (`is_active` = (`effective_to` IS NULL));

-- Bảng 3.44: thời hạn hợp lệ; REJECTED bắt buộc có review_note (Seller xem lý do).
ALTER TABLE `product_green_evidence`
    ADD CONSTRAINT `chk_product_green_evidence_period` CHECK (`valid_to` > `valid_from`),
    ADD CONSTRAINT `chk_product_green_evidence_rejected_note` CHECK (`verification_status` <> 'REJECTED' OR (`review_note` IS NOT NULL AND TRIM(`review_note`) <> ''));

-- Bảng 3.70: từ chối / yêu cầu bổ sung phải có phản hồi cho Seller.
ALTER TABLE `green_claim`
    ADD CONSTRAINT `chk_green_claim_review_note_required` CHECK (`status` NOT IN ('REJECTED', 'NEEDS_INFO') OR (`review_note` IS NOT NULL AND TRIM(`review_note`) <> ''));

-- Bảng 3.42: version > 0; score 0–100 hoặc NULL (INCOMPLETE); điểm đã công bố không được NULL.
ALTER TABLE `green_evaluation`
    ADD CONSTRAINT `chk_green_evaluation_version_positive` CHECK (`version` > 0),
    ADD CONSTRAINT `chk_green_evaluation_score_range` CHECK (`score` IS NULL OR `score` BETWEEN 0 AND 100),
    ADD CONSTRAINT `chk_green_evaluation_published_has_score` CHECK (`status` <> 'PUBLISHED' OR `score` IS NOT NULL);

-- Bảng 3.69: điểm tiêu chí 0–100, trọng số chụp lại không âm.
ALTER TABLE `green_evaluation_detail`
    ADD CONSTRAINT `chk_green_evaluation_detail_score_range` CHECK (`score` BETWEEN 0 AND 100),
    ADD CONSTRAINT `chk_green_evaluation_detail_weight_non_negative` CHECK (`weight_snapshot` >= 0);

-- Bảng 3.40 / UC-22: SUSPENDED bắt buộc có suspended_reason.
ALTER TABLE `product`
    ADD CONSTRAINT `chk_product_suspended_reason_required` CHECK (`status` <> 'SUSPENDED' OR (`suspended_reason` IS NOT NULL AND TRIM(`suspended_reason`) <> ''));

-- Bảng 3.46 / UC-09: từ chối chứng nhận bắt buộc có review_note.
ALTER TABLE `product_certification`
    ADD CONSTRAINT `chk_product_certification_rejected_note` CHECK (`verification_status` <> 'REJECTED' OR (`review_note` IS NOT NULL AND TRIM(`review_note`) <> ''));

-- UC-15: từ chối hồ sơ mở shop bắt buộc có lý do.
ALTER TABLE `shop`
    ADD CONSTRAINT `chk_shop_rejected_note` CHECK (`status` <> 'REJECTED' OR (`review_note` IS NOT NULL AND TRIM(`review_note`) <> ''));
