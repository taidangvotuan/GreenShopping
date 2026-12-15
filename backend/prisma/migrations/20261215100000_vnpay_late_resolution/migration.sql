-- GS-06: Admin ghi nhận đã xử lý ca VNPAY báo thành công sau khi đơn đã hết hạn / bị hủy (phương án A,
-- chủ dự án duyệt 15/12): kết quả, ghi chú, người xác nhận, thời điểm. Đơn và payment giữ nguyên trạng thái.
-- Chỉ thêm cột (cho phép NULL), không đổi dữ liệu hiện có.
ALTER TABLE `payment` ADD COLUMN `late_resolution` ENUM('REFUNDED', 'NOT_CHARGED') NULL,
    ADD COLUMN `late_resolution_note` VARCHAR(255) NULL,
    ADD COLUMN `late_resolved_at` TIMESTAMP(3) NULL,
    ADD COLUMN `late_resolved_by` CHAR(36) NULL;

-- Kết quả, ghi chú và thời điểm cùng có hoặc cùng trống. Người xác nhận không nằm trong ràng buộc vì
-- về NULL khi tài khoản bị xóa (ON DELETE SET NULL; MySQL không cho CHECK trên cột có hành động khóa ngoại).
ALTER TABLE `payment` ADD CONSTRAINT `chk_payment_late_resolution` CHECK (
    (`late_resolution` IS NULL AND `late_resolution_note` IS NULL AND `late_resolved_at` IS NULL)
    OR (`late_resolution` IS NOT NULL AND `late_resolution_note` IS NOT NULL AND `late_resolved_at` IS NOT NULL)
);

-- CreateIndex
CREATE INDEX `payment_late_resolved_by_idx` ON `payment`(`late_resolved_by`);

-- AddForeignKey
ALTER TABLE `payment` ADD CONSTRAINT `payment_late_resolved_by_fkey` FOREIGN KEY (`late_resolved_by`) REFERENCES `user`(`user_id`) ON DELETE SET NULL ON UPDATE CASCADE;
