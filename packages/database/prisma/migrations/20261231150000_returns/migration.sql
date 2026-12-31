-- AlterTable
ALTER TABLE `campaigns` ADD COLUMN `stock_closed_at` DATETIME(3) NULL,
    ADD COLUMN `stock_closed_by_id` CHAR(36) NULL;

-- AlterTable
ALTER TABLE `central_stock_transactions` MODIFY `type` ENUM('OPENING', 'RECEIVE', 'RECEIVE_REVERSAL', 'ADJUST', 'DAMAGE', 'WRITE_OFF', 'DISPOSE', 'ALLOCATE', 'RETURN') NOT NULL;

-- AlterTable
ALTER TABLE `dealer_gift_inventory` ADD COLUMN `damaged` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `distributed` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `missing` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `returned` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `inventory_transactions` ADD COLUMN `distribution_id` CHAR(36) NULL,
    ADD COLUMN `return_id` CHAR(36) NULL,
    MODIFY `type` ENUM('ALLOCATE', 'RECEIVE', 'ADJUST', 'TRANSFER_IN', 'TRANSFER_OUT', 'RESERVE', 'ISSUE', 'RELEASE', 'GIVE', 'RETURN', 'DAMAGE', 'MISSING') NOT NULL;

-- CreateTable
CREATE TABLE `gift_distributions` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `gift_id` CHAR(36) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `given_on` DATE NOT NULL,
    `recipient_name` VARCHAR(120) NOT NULL,
    `recipient_type` ENUM('CUSTOMER', 'EMPLOYEE', 'DEALER', 'GUEST', 'OTHER') NOT NULL,
    `recipient_reference` VARCHAR(80) NULL,
    `mobile_lookup_hash` CHAR(64) NULL,
    `mobile_encrypted` VARCHAR(255) NULL,
    `mobile_last4` CHAR(4) NULL,
    `remarks` VARCHAR(500) NULL,
    `actor_user_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reversed_at` DATETIME(3) NULL,
    `reversed_by_id` CHAR(36) NULL,
    `reverse_reason` VARCHAR(500) NULL,

    UNIQUE INDEX `gift_distributions_reference_key`(`reference`),
    INDEX `gift_distributions_campaign_id_given_on_idx`(`campaign_id`, `given_on`),
    INDEX `gift_distributions_dealer_id_given_on_idx`(`dealer_id`, `given_on`),
    INDEX `gift_distributions_given_on_idx`(`given_on`),
    INDEX `gift_distributions_mobile_lookup_hash_idx`(`mobile_lookup_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_returns` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `returned_on` DATE NOT NULL,
    `returned_by` VARCHAR(120) NULL,
    `remarks` VARCHAR(500) NULL,
    `actor_user_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reversed_at` DATETIME(3) NULL,
    `reversed_by_id` CHAR(36) NULL,
    `reverse_reason` VARCHAR(500) NULL,

    UNIQUE INDEX `stock_returns_reference_key`(`reference`),
    INDEX `stock_returns_campaign_id_created_at_idx`(`campaign_id`, `created_at`),
    INDEX `stock_returns_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_return_items` (
    `return_id` CHAR(36) NOT NULL,
    `gift_id` CHAR(36) NOT NULL,
    `expected` INTEGER NOT NULL,
    `returned` INTEGER NOT NULL,
    `damaged` INTEGER NOT NULL,
    `missing` INTEGER NOT NULL,

    PRIMARY KEY (`return_id`, `gift_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_attachments` (
    `id` CHAR(36) NOT NULL,
    `distribution_id` CHAR(36) NULL,
    `return_id` CHAR(36) NULL,
    `mime_type` VARCHAR(60) NOT NULL,
    `bytes` MEDIUMBLOB NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `stock_attachments_distribution_id_key`(`distribution_id`),
    UNIQUE INDEX `stock_attachments_return_id_key`(`return_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `sms_delivery_logs_created_at_idx` ON `sms_delivery_logs`(`created_at`);

-- AddForeignKey
ALTER TABLE `campaigns` ADD CONSTRAINT `campaigns_stock_closed_by_id_fkey` FOREIGN KEY (`stock_closed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transactions` ADD CONSTRAINT `inventory_transactions_distribution_id_fkey` FOREIGN KEY (`distribution_id`) REFERENCES `gift_distributions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transactions` ADD CONSTRAINT `inventory_transactions_return_id_fkey` FOREIGN KEY (`return_id`) REFERENCES `stock_returns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_distributions` ADD CONSTRAINT `gift_distributions_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_distributions` ADD CONSTRAINT `gift_distributions_dealer_id_fkey` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_distributions` ADD CONSTRAINT `gift_distributions_gift_id_fkey` FOREIGN KEY (`gift_id`) REFERENCES `gift_master`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_distributions` ADD CONSTRAINT `gift_distributions_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_distributions` ADD CONSTRAINT `gift_distributions_reversed_by_id_fkey` FOREIGN KEY (`reversed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_returns` ADD CONSTRAINT `stock_returns_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_returns` ADD CONSTRAINT `stock_returns_dealer_id_fkey` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_returns` ADD CONSTRAINT `stock_returns_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_returns` ADD CONSTRAINT `stock_returns_reversed_by_id_fkey` FOREIGN KEY (`reversed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_return_items` ADD CONSTRAINT `stock_return_items_return_id_fkey` FOREIGN KEY (`return_id`) REFERENCES `stock_returns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_return_items` ADD CONSTRAINT `stock_return_items_gift_id_fkey` FOREIGN KEY (`gift_id`) REFERENCES `gift_master`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_attachments` ADD CONSTRAINT `stock_attachments_distribution_id_fkey` FOREIGN KEY (`distribution_id`) REFERENCES `gift_distributions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_attachments` ADD CONSTRAINT `stock_attachments_return_id_fkey` FOREIGN KEY (`return_id`) REFERENCES `stock_returns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express. The balance now also has gifts that were given without a spin or came back. An earlier version of the app leaves those at 0.
ALTER TABLE `dealer_gift_inventory` DROP CONSTRAINT `chk_inventory_balance`;
ALTER TABLE `dealer_gift_inventory`
  ADD CONSTRAINT `chk_inventory_balance` CHECK (`available` = `allocated` + `received` + `transfer_in` - `transfer_out` + `adjusted` - `reserved` - `issued` - `distributed` - `returned` - `damaged` - `missing`),
  ADD CONSTRAINT `chk_inventory_left_not_negative` CHECK (`distributed` >= 0 AND `returned` >= 0 AND `damaged` >= 0 AND `missing` >= 0);
-- Undoing writes the same movement again with a minus.
ALTER TABLE `inventory_transactions` DROP CONSTRAINT `chk_ledger_quantity`;
ALTER TABLE `inventory_transactions` ADD CONSTRAINT `chk_ledger_quantity` CHECK (`quantity` <> 0 AND (`type` IN ('ADJUST', 'GIVE', 'RETURN', 'DAMAGE', 'MISSING') OR `quantity` > 0));
ALTER TABLE `gift_distributions` ADD CONSTRAINT `chk_distribution_quantity` CHECK (`quantity` > 0);
ALTER TABLE `stock_return_items` ADD CONSTRAINT `chk_return_item` CHECK (`returned` >= 0 AND `damaged` >= 0 AND `missing` >= 0 AND `returned` + `damaged` + `missing` > 0 AND `returned` + `damaged` + `missing` <= `expected`);
