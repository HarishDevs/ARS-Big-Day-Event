-- CreateTable
CREATE TABLE `gift_messages` (
    `id` CHAR(36) NOT NULL,
    `issuance_id` CHAR(36) NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'SUCCESS', 'RETRY_SCHEDULED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `next_attempt_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `locked_at` DATETIME(3) NULL,
    `locked_by` VARCHAR(60) NULL,
    `provider_message_id` VARCHAR(120) NULL,
    `last_error` VARCHAR(100) NULL,
    `queued_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `sent_at` DATETIME(3) NULL,

    UNIQUE INDEX `gift_messages_issuance_id_key`(`issuance_id`),
    INDEX `gift_messages_status_next_attempt_at_idx`(`status`, `next_attempt_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `gift_messages` ADD CONSTRAINT `gift_messages_issuance_id_fkey` FOREIGN KEY (`issuance_id`) REFERENCES `gift_issuances`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

