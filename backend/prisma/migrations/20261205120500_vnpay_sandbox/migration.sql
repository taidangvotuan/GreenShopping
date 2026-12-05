ALTER TABLE `payment`
  MODIFY COLUMN `method` ENUM('COD', 'MOCK', 'VNPAY') NOT NULL,
  ADD COLUMN `vnpay_transaction_no` VARCHAR(15) NULL,
  ADD UNIQUE INDEX `uq_payment_vnpay_transaction` (`vnpay_transaction_no`);
