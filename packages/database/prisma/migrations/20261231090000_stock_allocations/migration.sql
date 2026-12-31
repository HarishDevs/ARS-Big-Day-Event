-- AlterTable
ALTER TABLE `inventory_transactions` ADD COLUMN `allocation_id` CHAR(36) NULL;

-- AlterTable
ALTER TABLE `central_stock_transactions` ADD COLUMN `campaign_name` VARCHAR(160) NULL,
    MODIFY `type` ENUM('OPENING', 'RECEIVE', 'RECEIVE_REVERSAL', 'ADJUST', 'DAMAGE', 'WRITE_OFF', 'DISPOSE', 'ALLOCATE') NOT NULL;

-- CreateTable
CREATE TABLE `stock_allocations` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `kind` ENUM('FIRST', 'ADDITIONAL') NOT NULL,
    `reason` VARCHAR(500) NULL,
    `actor_user_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `stock_allocations_reference_key`(`reference`),
    INDEX `stock_allocations_campaign_id_created_at_idx`(`campaign_id`, `created_at`),
    INDEX `stock_allocations_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_allocation_items` (
    `allocation_id` CHAR(36) NOT NULL,
    `gift_id` CHAR(36) NOT NULL,
    `quantity` INTEGER NOT NULL,

    PRIMARY KEY (`allocation_id`, `gift_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_requests` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `gift_id` CHAR(36) NOT NULL,
    `quantity` INTEGER NOT NULL,
    `note` VARCHAR(500) NULL,
    `status` ENUM('OPEN', 'GIVEN', 'DECLINED', 'WITHDRAWN') NOT NULL DEFAULT 'OPEN',
    `requested_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `closed_by_id` CHAR(36) NULL,
    `closed_at` DATETIME(3) NULL,
    `answer` VARCHAR(500) NULL,
    `allocation_id` CHAR(36) NULL,

    UNIQUE INDEX `stock_requests_reference_key`(`reference`),
    INDEX `stock_requests_status_created_at_idx`(`status`, `created_at`),
    INDEX `stock_requests_campaign_id_dealer_id_gift_id_status_idx`(`campaign_id`, `dealer_id`, `gift_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `inventory_transactions` ADD CONSTRAINT `inventory_transactions_allocation_id_fkey` FOREIGN KEY (`allocation_id`) REFERENCES `stock_allocations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_allocations` ADD CONSTRAINT `stock_allocations_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_allocations` ADD CONSTRAINT `stock_allocations_dealer_id_fkey` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_allocations` ADD CONSTRAINT `stock_allocations_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_allocation_items` ADD CONSTRAINT `stock_allocation_items_allocation_id_fkey` FOREIGN KEY (`allocation_id`) REFERENCES `stock_allocations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_allocation_items` ADD CONSTRAINT `stock_allocation_items_gift_id_fkey` FOREIGN KEY (`gift_id`) REFERENCES `gift_master`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_requests` ADD CONSTRAINT `stock_requests_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_requests` ADD CONSTRAINT `stock_requests_dealer_id_fkey` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_requests` ADD CONSTRAINT `stock_requests_gift_id_fkey` FOREIGN KEY (`gift_id`) REFERENCES `gift_master`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_requests` ADD CONSTRAINT `stock_requests_requested_by_id_fkey` FOREIGN KEY (`requested_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_requests` ADD CONSTRAINT `stock_requests_closed_by_id_fkey` FOREIGN KEY (`closed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_requests` ADD CONSTRAINT `stock_requests_allocation_id_fkey` FOREIGN KEY (`allocation_id`) REFERENCES `stock_allocations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.
ALTER TABLE `stock_allocation_items` ADD CONSTRAINT `chk_allocation_quantity` CHECK (`quantity` > 0);
ALTER TABLE `stock_requests`
  ADD CONSTRAINT `chk_request_quantity` CHECK (`quantity` > 0),
  ADD CONSTRAINT `chk_request_closed` CHECK ((`status` = 'OPEN') = (`closed_at` IS NULL));
