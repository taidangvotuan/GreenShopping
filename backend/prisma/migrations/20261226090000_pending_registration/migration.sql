-- Xác thực email khi đăng ký: thông tin đăng ký chờ ở bảng này, chỉ tạo `user` sau khi nhập đúng mã gửi tới email.
CREATE TABLE `pending_registration` (
    `pending_registration_id` CHAR(36) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `phone` VARCHAR(20) NOT NULL,
    `full_name` VARCHAR(150) NOT NULL,
    `date_of_birth` DATE NOT NULL,
    `address_line` VARCHAR(255) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `inviter_id` CHAR(36) NULL,
    `code_hash` CHAR(64) NOT NULL,
    `code_sent_at` DATETIME(3) NOT NULL,
    `send_count` INTEGER NOT NULL DEFAULT 1,
    `failed_attempts` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `pending_registration_email_idx`(`email`),
    INDEX `pending_registration_created_at_idx`(`created_at`),
    INDEX `pending_registration_inviter_id_idx`(`inviter_id`),
    PRIMARY KEY (`pending_registration_id`),
    CONSTRAINT `pending_registration_inviter_id_fkey` FOREIGN KEY (`inviter_id`) REFERENCES `user`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
