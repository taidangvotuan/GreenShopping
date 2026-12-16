-- COD-01: đơn COD hoàn tất khi số còn phải thu đã về 0 (các đơn con có tiền đều bị hủy) từng bị đặt
-- PENDING_MANUAL_RECONCILIATION, trong khi đối soát COD từ chối số tiền 0 → kẹt mãi. Mã mới tất toán ngay
-- (SUCCEEDED). Migration này chuyển các dòng đã kẹt theo cùng quy tắc: SUCCEEDED, resolved_at = lúc chạy,
-- thêm đúng một payment_event SUCCEEDED; không đặt cod_reconciled_at vì không có tiền thu hộ để đối soát.
-- Chỉ chọn dòng còn ở trạng thái kẹt nên chạy lại không thay đổi gì thêm.
INSERT INTO `payment_event` (`payment_id`, `status`, `created_at`)
SELECT p.`payment_id`, 'SUCCEEDED', CURRENT_TIMESTAMP(3)
FROM `payment` p
JOIN `master_order` m ON m.`master_order_id` = p.`master_order_id`
WHERE p.`method` = 'COD'
  AND p.`status` = 'PENDING_MANUAL_RECONCILIATION'
  AND p.`amount` = 0
  AND p.`cod_reconciled_at` IS NULL
  AND m.`status` = 'COMPLETED';

UPDATE `payment` p
JOIN `master_order` m ON m.`master_order_id` = p.`master_order_id`
SET p.`status` = 'SUCCEEDED',
    p.`resolved_at` = CURRENT_TIMESTAMP(3)
WHERE p.`method` = 'COD'
  AND p.`status` = 'PENDING_MANUAL_RECONCILIATION'
  AND p.`amount` = 0
  AND p.`cod_reconciled_at` IS NULL
  AND m.`status` = 'COMPLETED';
