ALTER TABLE `order_status_event` ADD COLUMN `source` ENUM('SELLER', 'SIMULATION', 'MANUAL') NULL;
ALTER TABLE `payment` ADD COLUMN `cod_reconciled_at` TIMESTAMP(3) NULL;
