-- Chuông thông báo cho khách: chỉ lưu mốc đã xem, nội dung dựng từ các bảng lịch sử sẵn có.
CREATE TABLE `notification_state` (
    `user_id` CHAR(36) NOT NULL,
    `seen_at` TIMESTAMP(3) NOT NULL,
    PRIMARY KEY (`user_id`),
    CONSTRAINT `notification_state_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Voucher có sẵn: lấy ngày bắt đầu làm ngày tạo để không bị báo là khuyến mãi mới.
ALTER TABLE `promotion` ADD COLUMN `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);
UPDATE `promotion` SET `created_at` = `starts_at`;
