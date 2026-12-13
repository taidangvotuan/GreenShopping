-- Mã mời riêng cho cả tài khoản cũ và tài khoản tạo trực tiếp qua Prisma (kể cả seed).
ALTER TABLE `user` ADD COLUMN `referral_code` CHAR(12) NULL;
UPDATE `user` SET `referral_code` = HEX(RANDOM_BYTES(6)) WHERE `referral_code` IS NULL;
ALTER TABLE `user`
    MODIFY `referral_code` CHAR(12) NOT NULL DEFAULT (HEX(RANDOM_BYTES(6))),
    ADD UNIQUE INDEX `user_referral_code_key` (`referral_code`);

ALTER TABLE `promotion`
    ADD COLUMN `eligibility` ENUM('ALL', 'NEW_CUSTOMER', 'REFERRER') NOT NULL DEFAULT 'ALL',
    ADD COLUMN `min_referrals` INT NOT NULL DEFAULT 1,
    ADD COLUMN `per_user_limit` INT NOT NULL DEFAULT 1,
    ADD CONSTRAINT `chk_promotion_min_referrals` CHECK (`min_referrals` > 0),
    ADD CONSTRAINT `chk_promotion_per_user_limit` CHECK (`per_user_limit` > 0);

CREATE TABLE `referral` (
    `referral_id` CHAR(36) NOT NULL,
    `inviter_id` CHAR(36) NOT NULL,
    `invitee_id` CHAR(36) NOT NULL,
    `status` ENUM('PENDING', 'QUALIFIED') NOT NULL DEFAULT 'PENDING',
    `created_at` TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `qualified_at` TIMESTAMP(3) NULL,
    PRIMARY KEY (`referral_id`),
    UNIQUE INDEX `referral_invitee_id_key` (`invitee_id`),
    INDEX `referral_inviter_id_status_idx` (`inviter_id`, `status`),
    CONSTRAINT `chk_referral_distinct_users` CHECK (`inviter_id` <> `invitee_id`),
    CONSTRAINT `referral_inviter_id_fkey` FOREIGN KEY (`inviter_id`) REFERENCES `user`(`user_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT `referral_invitee_id_fkey` FOREIGN KEY (`invitee_id`) REFERENCES `user`(`user_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `promotion_redemption` (
    `redemption_id` CHAR(36) NOT NULL,
    `promotion_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `master_order_id` CHAR(36) NOT NULL,
    `status` ENUM('APPLIED', 'RELEASED') NOT NULL DEFAULT 'APPLIED',
    `created_at` TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `released_at` TIMESTAMP(3) NULL,
    PRIMARY KEY (`redemption_id`),
    UNIQUE INDEX `promotion_redemption_master_order_id_key` (`master_order_id`),
    INDEX `promotion_redemption_user_id_promotion_id_status_idx` (`user_id`, `promotion_id`, `status`),
    CONSTRAINT `promotion_redemption_promotion_id_fkey` FOREIGN KEY (`promotion_id`) REFERENCES `promotion`(`promotion_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `promotion_redemption_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `promotion_redemption_master_order_id_fkey` FOREIGN KEY (`master_order_id`) REFERENCES `master_order`(`master_order_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Đơn cũ chỉ lưu mã. Khôi phục lượt khi còn đối chiếu được mã đó với voucher.
INSERT INTO `promotion_redemption`
    (`redemption_id`, `promotion_id`, `user_id`, `master_order_id`, `status`, `created_at`, `released_at`)
SELECT UUID(), p.promotion_id, o.user_id, o.master_order_id,
       IF(o.status = 'CANCELLED', 'RELEASED', 'APPLIED'), o.created_at,
       IF(o.status = 'CANCELLED', o.updated_at, NULL)
FROM `master_order` o JOIN `promotion` p ON p.code = o.voucher_code;
