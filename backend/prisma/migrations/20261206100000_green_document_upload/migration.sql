-- Minh chứng tiêu chí và tuyên bố xanh: Seller nộp URL HOẶC tệp (PDF/JPEG/PNG/WebP, tối đa 5 MiB).
-- Tệp lưu trong CSDL như product_certification.document_pdf; chỉ chủ shop và Staff/Admin tải được.

ALTER TABLE `product_green_evidence`
    MODIFY COLUMN `document_url` TEXT NULL,
    ADD COLUMN `document_file` LONGBLOB NULL,
    ADD COLUMN `document_mime` VARCHAR(50) NULL,
    ADD CONSTRAINT `chk_green_evidence_document` CHECK ((`document_url` IS NULL) <> (`document_file` IS NULL)),
    ADD CONSTRAINT `chk_green_evidence_document_mime` CHECK ((`document_file` IS NULL) = (`document_mime` IS NULL));

ALTER TABLE `green_claim`
    ADD COLUMN `evidence_file` LONGBLOB NULL,
    ADD COLUMN `evidence_mime` VARCHAR(50) NULL,
    ADD CONSTRAINT `chk_green_claim_evidence` CHECK (`evidence_url` IS NULL OR `evidence_file` IS NULL),
    ADD CONSTRAINT `chk_green_claim_evidence_mime` CHECK ((`evidence_file` IS NULL) = (`evidence_mime` IS NULL));
