ALTER TABLE `product`
  ADD COLUMN `weight_grams` INTEGER UNSIGNED NULL,
  ADD CONSTRAINT `chk_product_weight_grams` CHECK (`weight_grams` BETWEEN 1 AND 1000000);
