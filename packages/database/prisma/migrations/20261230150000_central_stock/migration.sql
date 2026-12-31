-- CreateTable
CREATE TABLE `gift_suppliers` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `contact_person` VARCHAR(120) NULL,
    `phone_encrypted` VARCHAR(255) NULL,
    `email` VARCHAR(190) NULL,
    `address` VARCHAR(500) NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `gift_suppliers_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `central_stock` (
    `gift_id` CHAR(36) NOT NULL,
    `available` INTEGER NOT NULL DEFAULT 0,
    `damaged` INTEGER NOT NULL DEFAULT 0,
    `unit` VARCHAR(20) NOT NULL DEFAULT 'Nos',
    `unit_cost` DECIMAL(12, 2) NULL,
    `supplier_id` CHAR(36) NULL,
    `minimum` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `central_stock_available_idx`(`available`),
    PRIMARY KEY (`gift_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `central_stock_transactions` (
    `id` CHAR(36) NOT NULL,
    `gift_id` CHAR(36) NOT NULL,
    `type` ENUM('OPENING', 'RECEIVE', 'RECEIVE_REVERSAL', 'ADJUST', 'DAMAGE', 'WRITE_OFF', 'DISPOSE') NOT NULL,
    `available_change` INTEGER NOT NULL,
    `damaged_change` INTEGER NOT NULL DEFAULT 0,
    `available_after` INTEGER NOT NULL,
    `damaged_after` INTEGER NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `idempotency_key` VARCHAR(120) NOT NULL,
    `receipt_id` CHAR(36) NULL,
    `actor_user_id` CHAR(36) NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `central_stock_transactions_idempotency_key_key`(`idempotency_key`),
    INDEX `central_stock_transactions_gift_id_created_at_idx`(`gift_id`, `created_at`),
    INDEX `central_stock_transactions_type_created_at_idx`(`type`, `created_at`),
    INDEX `central_stock_transactions_created_at_idx`(`created_at`),
    INDEX `central_stock_transactions_reference_idx`(`reference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gift_purchases` (
    `id` CHAR(36) NOT NULL,
    `number` VARCHAR(40) NOT NULL,
    `supplier_id` CHAR(36) NOT NULL,
    `purchase_date` DATE NOT NULL,
    `invoice_number` VARCHAR(80) NULL,
    `invoice_date` DATE NULL,
    `reference` VARCHAR(120) NULL,
    `remarks` VARCHAR(500) NULL,
    `status` ENUM('ORDERED', 'PARTLY_RECEIVED', 'RECEIVED', 'CANCELLED') NOT NULL DEFAULT 'ORDERED',
    `total` DECIMAL(18, 2) NOT NULL,
    `cancel_reason` VARCHAR(500) NULL,
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `gift_purchases_number_key`(`number`),
    INDEX `gift_purchases_supplier_id_invoice_number_idx`(`supplier_id`, `invoice_number`),
    INDEX `gift_purchases_status_purchase_date_idx`(`status`, `purchase_date`),
    INDEX `gift_purchases_purchase_date_idx`(`purchase_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gift_purchase_items` (
    `id` CHAR(36) NOT NULL,
    `purchase_id` CHAR(36) NOT NULL,
    `gift_id` CHAR(36) NOT NULL,
    `quantity` INTEGER UNSIGNED NOT NULL,
    `unit_price` DECIMAL(12, 2) NOT NULL,
    `tax` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(18, 2) NOT NULL,

    UNIQUE INDEX `gift_purchase_items_purchase_id_gift_id_key`(`purchase_id`, `gift_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gift_invoices` (
    `purchase_id` CHAR(36) NOT NULL,
    `mime_type` VARCHAR(60) NOT NULL,
    `bytes` MEDIUMBLOB NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`purchase_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gift_receipts` (
    `id` CHAR(36) NOT NULL,
    `purchase_id` CHAR(36) NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `received_on` DATE NOT NULL,
    `remarks` VARCHAR(500) NULL,
    `received_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reversed_at` DATETIME(3) NULL,
    `reversed_by_id` CHAR(36) NULL,
    `reverse_reason` VARCHAR(500) NULL,

    UNIQUE INDEX `gift_receipts_reference_key`(`reference`),
    INDEX `gift_receipts_purchase_id_created_at_idx`(`purchase_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gift_receipt_items` (
    `receipt_id` CHAR(36) NOT NULL,
    `purchase_item_id` CHAR(36) NOT NULL,
    `received` INTEGER UNSIGNED NOT NULL,
    `damaged` INTEGER UNSIGNED NOT NULL DEFAULT 0,

    INDEX `gift_receipt_items_purchase_item_id_idx`(`purchase_item_id`),
    PRIMARY KEY (`receipt_id`, `purchase_item_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `gift_master_sku_idx` ON `gift_master`(`sku`);

-- AddForeignKey
ALTER TABLE `central_stock` ADD CONSTRAINT `central_stock_gift_id_fkey` FOREIGN KEY (`gift_id`) REFERENCES `gift_master`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `central_stock` ADD CONSTRAINT `central_stock_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `gift_suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `central_stock_transactions` ADD CONSTRAINT `central_stock_transactions_gift_id_fkey` FOREIGN KEY (`gift_id`) REFERENCES `central_stock`(`gift_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `central_stock_transactions` ADD CONSTRAINT `central_stock_transactions_receipt_id_fkey` FOREIGN KEY (`receipt_id`) REFERENCES `gift_receipts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `central_stock_transactions` ADD CONSTRAINT `central_stock_transactions_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_purchases` ADD CONSTRAINT `gift_purchases_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `gift_suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_purchases` ADD CONSTRAINT `gift_purchases_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_purchase_items` ADD CONSTRAINT `gift_purchase_items_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `gift_purchases`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_purchase_items` ADD CONSTRAINT `gift_purchase_items_gift_id_fkey` FOREIGN KEY (`gift_id`) REFERENCES `gift_master`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_invoices` ADD CONSTRAINT `gift_invoices_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `gift_purchases`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_receipts` ADD CONSTRAINT `gift_receipts_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `gift_purchases`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_receipts` ADD CONSTRAINT `gift_receipts_received_by_id_fkey` FOREIGN KEY (`received_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_receipts` ADD CONSTRAINT `gift_receipts_reversed_by_id_fkey` FOREIGN KEY (`reversed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_receipt_items` ADD CONSTRAINT `gift_receipt_items_receipt_id_fkey` FOREIGN KEY (`receipt_id`) REFERENCES `gift_receipts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_receipt_items` ADD CONSTRAINT `gift_receipt_items_purchase_item_id_fkey` FOREIGN KEY (`purchase_item_id`) REFERENCES `gift_purchase_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express.
ALTER TABLE `central_stock` ADD CONSTRAINT `chk_central_not_negative` CHECK (`available` >= 0 AND `damaged` >= 0);
ALTER TABLE `central_stock_transactions`
  ADD CONSTRAINT `chk_central_after` CHECK (`available_after` >= 0 AND `damaged_after` >= 0),
  ADD CONSTRAINT `chk_central_change` CHECK (`available_change` <> 0 OR `damaged_change` <> 0);
ALTER TABLE `gift_purchase_items` ADD CONSTRAINT `chk_purchase_item` CHECK (`quantity` > 0 AND `unit_price` >= 0 AND `tax` >= 0 AND `total` = `quantity` * `unit_price` + `tax`);
ALTER TABLE `gift_receipt_items` ADD CONSTRAINT `chk_receipt_item` CHECK (`received` > 0 AND `damaged` <= `received`);
