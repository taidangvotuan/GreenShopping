ALTER TABLE `sub_order`
    ADD COLUMN `shipping_method` ENUM('STANDARD', 'GREEN') NOT NULL DEFAULT 'STANDARD';

ALTER TABLE `shipment`
    MODIFY `tracking_code` VARCHAR(50) NOT NULL;
