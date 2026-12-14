-- UC-18: giữ nguyên điều kiện của mọi voucher hiện có.
ALTER TABLE `promotion`
    ADD COLUMN `min_green_score` DECIMAL(5,2) NULL,
    ADD CONSTRAINT `chk_promotion_min_green_score`
        CHECK (`min_green_score` IS NULL OR `min_green_score` BETWEEN 0 AND 100);
