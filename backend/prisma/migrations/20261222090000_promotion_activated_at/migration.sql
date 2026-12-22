-- R-06: lần gần nhất Admin bật lại voucher đang tắt (active false → true). Chuông lấy mốc khuyến mãi muộn nhất
-- trong created_at, starts_at và activated_at, nên voucher được bật lại báo như tin mới.
-- Dữ liệu cũ để NULL: không có lịch sử bật/tắt để suy ra, voucher cũ giữ mốc như trước.
ALTER TABLE `promotion` ADD COLUMN `activated_at` DATETIME(3) NULL;
