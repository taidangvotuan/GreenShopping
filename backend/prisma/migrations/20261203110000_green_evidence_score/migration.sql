ALTER TABLE `product_green_evidence`
  ADD COLUMN `verified_score` TINYINT UNSIGNED NULL,
  ADD CONSTRAINT `chk_product_green_evidence_verified_score`
    CHECK (`verified_score` BETWEEN 0 AND 100);
