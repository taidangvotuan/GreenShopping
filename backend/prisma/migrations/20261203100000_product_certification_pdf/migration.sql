ALTER TABLE `product_certification`
    MODIFY COLUMN `document_url` TEXT NULL,
    ADD COLUMN `document_pdf` LONGBLOB NULL,
    ADD COLUMN `current_version` BOOLEAN NULL;

UPDATE `product_certification` AS `certificate`
JOIN (
    SELECT `product_id`, `certification_id`, MAX(`version_no`) AS `version_no`
    FROM `product_certification`
    GROUP BY `product_id`, `certification_id`
) AS `latest`
    ON `latest`.`product_id` = `certificate`.`product_id`
    AND `latest`.`certification_id` = `certificate`.`certification_id`
    AND `latest`.`version_no` = `certificate`.`version_no`
SET `certificate`.`current_version` = TRUE;

ALTER TABLE `product_certification`
    MODIFY COLUMN `current_version` BOOLEAN NULL DEFAULT TRUE,
    ADD CONSTRAINT `uq_product_certification_current` UNIQUE (`product_id`, `certification_id`, `current_version`),
    ADD CONSTRAINT `chk_product_certification_current` CHECK (`current_version` IS NULL OR `current_version` = TRUE),
    ADD CONSTRAINT `chk_product_certification_document` CHECK ((`document_url` IS NULL) <> (`document_pdf` IS NULL));
