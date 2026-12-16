-- GS-14 (chủ dự án chọn phương án A, 15/12/2026): ngày sinh khai lúc đăng ký lưu ở hồ sơ user, chỉ trả cho
-- chính chủ; đăng ký không còn ghi ngày sinh vào audit_log.
-- Dữ liệu cũ: chép ngày sinh từ nhật ký REGISTER (new_value.dateOfBirth, dạng YYYY-MM-DD đã kiểm lúc đăng ký)
-- sang cột mới, rồi xóa khóa dateOfBirth khỏi các nhật ký đó. Tài khoản không có ngày sinh trong nhật ký giữ NULL.
-- Phần dữ liệu chạy lại an toàn: chỉ điền dòng còn NULL, nhật ký đã xóa khóa thì không còn gì để xóa.

ALTER TABLE `user` ADD COLUMN `date_of_birth` DATE NULL;

UPDATE `user` u
JOIN `audit_log` a ON a.`entity_type` = 'User' AND a.`entity_id` = u.`user_id` AND a.`action` = 'REGISTER'
SET u.`date_of_birth` = CAST(JSON_UNQUOTE(JSON_EXTRACT(a.`new_value`, '$.dateOfBirth')) AS DATE)
WHERE u.`date_of_birth` IS NULL
  AND JSON_UNQUOTE(JSON_EXTRACT(a.`new_value`, '$.dateOfBirth')) REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';

UPDATE `audit_log`
SET `new_value` = JSON_REMOVE(`new_value`, '$.dateOfBirth')
WHERE `action` = 'REGISTER'
  AND `entity_type` = 'User'
  AND JSON_CONTAINS_PATH(`new_value`, 'one', '$.dateOfBirth');
