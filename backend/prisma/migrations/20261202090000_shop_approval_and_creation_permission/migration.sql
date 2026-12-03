ALTER TABLE `shop` ADD COLUMN `rejection_reason` TEXT NULL;

DELETE `role_permission`
FROM `role_permission`
JOIN `role` ON `role`.`role_id` = `role_permission`.`role_id`
JOIN `permission` ON `permission`.`permission_id` = `role_permission`.`permission_id`
WHERE `role`.`name` IN ('CUSTOMER', 'ADMIN') AND `permission`.`permission_code` = 'shop:create';

INSERT INTO `role_permission` (`role_id`, `permission_id`)
SELECT `role`.`role_id`, `permission`.`permission_id`
FROM `role`
CROSS JOIN `permission`
WHERE `role`.`name` = 'SELLER' AND `permission`.`permission_code` = 'shop:create'
  AND NOT EXISTS (
    SELECT 1 FROM `role_permission`
    WHERE `role_permission`.`role_id` = `role`.`role_id`
      AND `role_permission`.`permission_id` = `permission`.`permission_id`
  );
