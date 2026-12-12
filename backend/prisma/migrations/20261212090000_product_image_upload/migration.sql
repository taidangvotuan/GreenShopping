-- Ảnh sản phẩm Seller tải lên từ máy (JPEG/PNG/WebP, tối đa 5 MiB). Tệp lưu trong CSDL giống tệp minh chứng xanh;
-- product_image.image_url trỏ tới GET /api/product-images/<image_file_id> nên bảng product_image không đổi.

-- CreateTable
CREATE TABLE `product_image_file` (
    `image_file_id` CHAR(36) NOT NULL,
    `uploaded_by` CHAR(36) NOT NULL,
    `mime` VARCHAR(20) NOT NULL,
    `byte_size` INTEGER NOT NULL,
    `data` MEDIUMBLOB NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `product_image_file_uploaded_by_created_at_idx`(`uploaded_by`, `created_at`),
    PRIMARY KEY (`image_file_id`),
    CONSTRAINT `chk_product_image_file_mime` CHECK (`mime` IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT `chk_product_image_file_size` CHECK (`byte_size` > 0 AND `byte_size` <= 5242880)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `product_image_file` ADD CONSTRAINT `product_image_file_uploaded_by_fkey` FOREIGN KEY (`uploaded_by`) REFERENCES `user`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
