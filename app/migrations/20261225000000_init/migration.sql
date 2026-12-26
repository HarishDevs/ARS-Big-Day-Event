-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `email` VARCHAR(190) NULL,
    `firebase_uid` VARCHAR(128) NULL,
    `mobile_lookup_hash` CHAR(64) NOT NULL,
    `mobile_encrypted` VARCHAR(255) NOT NULL,
    `mobile_last4` CHAR(4) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `last_login_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    UNIQUE INDEX `users_firebase_uid_key`(`firebase_uid`),
    UNIQUE INDEX `users_mobile_lookup_hash_key`(`mobile_lookup_hash`),
    INDEX `users_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `roles` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(255) NULL,

    UNIQUE INDEX `roles_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `permissions` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(80) NOT NULL,
    `description` VARCHAR(255) NULL,

    UNIQUE INDEX `permissions_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `role_permissions` (
    `role_id` CHAR(36) NOT NULL,
    `permission_id` CHAR(36) NOT NULL,

    PRIMARY KEY (`role_id`, `permission_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_roles` (
    `user_id` CHAR(36) NOT NULL,
    `role_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `role_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dealer_users` (
    `user_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`user_id`, `dealer_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `admin_sessions` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `last_seen_at` DATETIME(3) NULL,
    `ip_hash` CHAR(64) NULL,
    `user_agent` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `admin_sessions_token_hash_key`(`token_hash`),
    INDEX `admin_sessions_user_id_revoked_at_idx`(`user_id`, `revoked_at`),
    INDEX `admin_sessions_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `otp_verifications` (
    `id` CHAR(36) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `mobile_lookup_hash` CHAR(64) NOT NULL,
    `code_hash` CHAR(64) NOT NULL,
    `status` ENUM('PENDING', 'VERIFIED', 'EXPIRED', 'LOCKED', 'SUPERSEDED') NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `max_attempts` INTEGER UNSIGNED NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `resend_after` DATETIME(3) NOT NULL,
    `verified_at` DATETIME(3) NULL,
    `ip_hash` CHAR(64) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `otp_verifications_mobile_lookup_hash_campaign_id_created_at_idx`(`mobile_lookup_hash`, `campaign_id`, `created_at`),
    INDEX `otp_verifications_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_sessions` (
    `id` CHAR(36) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `mobile_lookup_hash` CHAR(64) NOT NULL,
    `mobile_encrypted` VARCHAR(255) NOT NULL,
    `customer_id` CHAR(36) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `customer_sessions_token_hash_key`(`token_hash`),
    INDEX `customer_sessions_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rate_limit_buckets` (
    `bucket_key` VARCHAR(120) NOT NULL,
    `window_start` DATETIME(3) NOT NULL,
    `hits` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `expires_at` DATETIME(3) NOT NULL,

    INDEX `rate_limit_buckets_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`bucket_key`, `window_start`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dealers` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `address` VARCHAR(500) NULL,
    `city` VARCHAR(100) NULL,
    `state` VARCHAR(100) NULL,
    `contact_person` VARCHAR(120) NULL,
    `mobile_encrypted` VARCHAR(255) NULL,
    `email` VARCHAR(190) NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `dealers_code_key`(`code`),
    INDEX `dealers_status_name_idx`(`status`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaigns` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `description` TEXT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `status` ENUM('DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `winning_strategy` ENUM('UNIFORM_ELIGIBLE', 'WEIGHTED') NOT NULL DEFAULT 'UNIFORM_ELIGIBLE',
    `registration_config` JSON NULL,
    `reservation_days` INTEGER UNSIGNED NULL,
    `terms_and_conditions` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `campaigns_code_key`(`code`),
    INDEX `campaigns_status_starts_at_ends_at_idx`(`status`, `starts_at`, `ends_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaign_dealers` (
    `campaign_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `campaign_dealers_dealer_id_idx`(`dealer_id`),
    PRIMARY KEY (`campaign_id`, `dealer_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `booth_devices` (
    `id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `last_seen_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `booth_devices_code_key`(`code`),
    INDEX `booth_devices_dealer_id_idx`(`dealer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `qr_codes` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(60) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `booth_device_id` CHAR(36) NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `qr_codes_code_key`(`code`),
    INDEX `qr_codes_campaign_id_dealer_id_idx`(`campaign_id`, `dealer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gift_master` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NULL,
    `category` VARCHAR(80) NULL,
    `sku` VARCHAR(80) NULL,
    `external_reference` VARCHAR(120) NULL,
    `image_id` CHAR(36) NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `gift_master_code_key`(`code`),
    INDEX `gift_master_status_name_idx`(`status`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaign_gifts` (
    `id` CHAR(36) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `gift_id` CHAR(36) NOT NULL,
    `display_name` VARCHAR(120) NULL,
    `display_image_id` CHAR(36) NULL,
    `display_order` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `weight` INTEGER UNSIGNED NOT NULL DEFAULT 1,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `campaign_gifts_campaign_id_dealer_id_display_order_idx`(`campaign_id`, `dealer_id`, `display_order`),
    UNIQUE INDEX `campaign_gifts_dealer_id_campaign_id_gift_id_key`(`dealer_id`, `campaign_id`, `gift_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dealer_gift_inventory` (
    `id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `gift_id` CHAR(36) NOT NULL,
    `allocated` INTEGER NOT NULL DEFAULT 0,
    `received` INTEGER NOT NULL DEFAULT 0,
    `transfer_in` INTEGER NOT NULL DEFAULT 0,
    `transfer_out` INTEGER NOT NULL DEFAULT 0,
    `adjusted` INTEGER NOT NULL DEFAULT 0,
    `reserved` INTEGER NOT NULL DEFAULT 0,
    `issued` INTEGER NOT NULL DEFAULT 0,
    `available` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `dealer_gift_inventory_campaign_id_available_idx`(`campaign_id`, `available`),
    UNIQUE INDEX `dealer_gift_inventory_dealer_id_campaign_id_gift_id_key`(`dealer_id`, `campaign_id`, `gift_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_transactions` (
    `id` CHAR(36) NOT NULL,
    `inventory_id` CHAR(36) NOT NULL,
    `type` ENUM('ALLOCATE', 'RECEIVE', 'ADJUST', 'TRANSFER_IN', 'TRANSFER_OUT', 'RESERVE', 'ISSUE', 'RELEASE') NOT NULL,
    `quantity` INTEGER NOT NULL,
    `available_after` INTEGER NOT NULL,
    `reserved_after` INTEGER NOT NULL,
    `issued_after` INTEGER NOT NULL,
    `idempotency_key` VARCHAR(120) NOT NULL,
    `spin_result_id` CHAR(36) NULL,
    `transfer_id` CHAR(36) NULL,
    `actor_user_id` CHAR(36) NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `inventory_transactions_idempotency_key_key`(`idempotency_key`),
    INDEX `inventory_transactions_inventory_id_created_at_idx`(`inventory_id`, `created_at`),
    INDEX `inventory_transactions_type_created_at_idx`(`type`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_transfers` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `from_dealer_id` CHAR(36) NOT NULL,
    `to_dealer_id` CHAR(36) NOT NULL,
    `actor_user_id` CHAR(36) NOT NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `inventory_transfers_reference_key`(`reference`),
    INDEX `inventory_transfers_campaign_id_created_at_idx`(`campaign_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_transfer_items` (
    `transfer_id` CHAR(36) NOT NULL,
    `from_inventory_id` CHAR(36) NOT NULL,
    `quantity` INTEGER NOT NULL,

    PRIMARY KEY (`transfer_id`, `from_inventory_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customers` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `mobile_lookup_hash` CHAR(64) NOT NULL,
    `mobile_encrypted` VARCHAR(255) NOT NULL,
    `mobile_last4` CHAR(4) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customers_mobile_lookup_hash_key`(`mobile_lookup_hash`),
    INDEX `customers_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `participations` (
    `id` CHAR(36) NOT NULL,
    `reference` VARCHAR(40) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `dealer_id` CHAR(36) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `mobile_lookup_hash` CHAR(64) NOT NULL,
    `status` ENUM('REGISTERED', 'SPUN') NOT NULL DEFAULT 'REGISTERED',
    `consent_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `participations_reference_key`(`reference`),
    INDEX `participations_dealer_id_campaign_id_created_at_idx`(`dealer_id`, `campaign_id`, `created_at`),
    UNIQUE INDEX `participations_campaign_id_mobile_lookup_hash_key`(`campaign_id`, `mobile_lookup_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_leads` (
    `id` CHAR(36) NOT NULL,
    `participation_id` CHAR(36) NOT NULL,
    `customer_name` VARCHAR(120) NOT NULL,
    `customer_type` VARCHAR(80) NULL,
    `city` VARCHAR(120) NULL,
    `extra_fields` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `customer_leads_participation_id_key`(`participation_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `spin_results` (
    `id` CHAR(36) NOT NULL,
    `participation_id` CHAR(36) NOT NULL,
    `inventory_id` CHAR(36) NOT NULL,
    `gift_name` VARCHAR(120) NOT NULL,
    `strategy` ENUM('UNIFORM_ELIGIBLE', 'WEIGHTED') NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `spin_results_participation_id_key`(`participation_id`),
    INDEX `spin_results_inventory_id_created_at_idx`(`inventory_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gift_issuances` (
    `id` CHAR(36) NOT NULL,
    `spin_result_id` CHAR(36) NOT NULL,
    `status` ENUM('RESERVED', 'ISSUED', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'RESERVED',
    `reserved_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NULL,
    `closed_at` DATETIME(3) NULL,
    `closed_by_id` CHAR(36) NULL,
    `remarks` VARCHAR(500) NULL,

    UNIQUE INDEX `gift_issuances_spin_result_id_key`(`spin_result_id`),
    INDEX `gift_issuances_status_reserved_at_idx`(`status`, `reserved_at`),
    INDEX `gift_issuances_status_expires_at_idx`(`status`, `expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `salesforce_sync_outbox` (
    `id` CHAR(36) NOT NULL,
    `lead_id` CHAR(36) NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'SUCCESS', 'RETRY_SCHEDULED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `next_attempt_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `locked_at` DATETIME(3) NULL,
    `locked_by` VARCHAR(60) NULL,
    `salesforce_lead_id` VARCHAR(18) NULL,
    `last_error` VARCHAR(1000) NULL,
    `synced_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `salesforce_sync_outbox_lead_id_key`(`lead_id`),
    UNIQUE INDEX `salesforce_sync_outbox_salesforce_lead_id_key`(`salesforce_lead_id`),
    INDEX `salesforce_sync_outbox_status_next_attempt_at_idx`(`status`, `next_attempt_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `salesforce_sync_logs` (
    `id` CHAR(36) NOT NULL,
    `outbox_id` CHAR(36) NOT NULL,
    `attempt` INTEGER UNSIGNED NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'SUCCESS', 'RETRY_SCHEDULED', 'FAILED') NOT NULL,
    `http_status` INTEGER NULL,
    `error_code` VARCHAR(100) NULL,
    `error_message` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `salesforce_sync_logs_outbox_id_created_at_idx`(`outbox_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sms_delivery_logs` (
    `id` CHAR(36) NOT NULL,
    `otp_verification_id` CHAR(36) NOT NULL,
    `provider` VARCHAR(50) NOT NULL,
    `provider_message_id` VARCHAR(120) NULL,
    `status` ENUM('QUEUED', 'SENT', 'DELIVERED', 'FAILED') NOT NULL DEFAULT 'QUEUED',
    `error_code` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `sms_delivery_logs_otp_verification_id_idx`(`otp_verification_id`),
    INDEX `sms_delivery_logs_provider_message_id_idx`(`provider_message_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_locks` (
    `name` VARCHAR(60) NOT NULL,
    `locked_by` VARCHAR(60) NOT NULL,
    `locked_until` DATETIME(3) NOT NULL,

    PRIMARY KEY (`name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `file_assets` (
    `id` CHAR(36) NOT NULL,
    `storage_key` VARCHAR(190) NOT NULL,
    `mime_type` VARCHAR(60) NOT NULL,
    `size_bytes` INTEGER UNSIGNED NOT NULL,
    `width` INTEGER UNSIGNED NULL,
    `height` INTEGER UNSIGNED NULL,
    `sha256` CHAR(64) NOT NULL,
    `uploaded_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `file_assets_storage_key_key`(`storage_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `branding_settings` (
    `id` CHAR(36) NOT NULL,
    `scope_key` VARCHAR(36) NOT NULL,
    `campaign_id` CHAR(36) NULL,
    `company_logo_id` CHAR(36) NULL,
    `campaign_logo_id` CHAR(36) NULL,
    `banner_id` CHAR(36) NULL,
    `theme` JSON NULL,
    `welcome_message` VARCHAR(500) NULL,
    `instructions` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `branding_settings_scope_key_key`(`scope_key`),
    UNIQUE INDEX `branding_settings_campaign_id_key`(`campaign_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `system_settings` (
    `key` VARCHAR(100) NOT NULL,
    `value` JSON NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` CHAR(36) NOT NULL,
    `actor_user_id` CHAR(36) NULL,
    `dealer_id` CHAR(36) NULL,
    `action` VARCHAR(80) NOT NULL,
    `entity_type` VARCHAR(60) NOT NULL,
    `entity_id` VARCHAR(60) NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `request_id` VARCHAR(60) NULL,
    `ip_hash` CHAR(64) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_entity_type_entity_id_created_at_idx`(`entity_type`, `entity_id`, `created_at`),
    INDEX `audit_logs_actor_user_id_created_at_idx`(`actor_user_id`, `created_at`),
    INDEX `audit_logs_dealer_id_created_at_idx`(`dealer_id`, `created_at`),
    INDEX `audit_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_permission_id_fkey` FOREIGN KEY (`permission_id`) REFERENCES `permissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dealer_users` ADD CONSTRAINT `dealer_users_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dealer_users` ADD CONSTRAINT `dealer_users_dealer_id_fkey` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_sessions` ADD CONSTRAINT `admin_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `otp_verifications` ADD CONSTRAINT `otp_verifications_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `otp_verifications` ADD CONSTRAINT `otp_verifications_dealer_id_fkey` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_sessions` ADD CONSTRAINT `customer_sessions_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_sessions` ADD CONSTRAINT `customer_sessions_dealer_id_fkey` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_sessions` ADD CONSTRAINT `customer_sessions_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_dealers` ADD CONSTRAINT `campaign_dealers_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_dealers` ADD CONSTRAINT `campaign_dealers_dealer_id_fkey` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `booth_devices` ADD CONSTRAINT `booth_devices_dealer_id_fkey` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qr_codes` ADD CONSTRAINT `qr_codes_campaign_id_dealer_id_fkey` FOREIGN KEY (`campaign_id`, `dealer_id`) REFERENCES `campaign_dealers`(`campaign_id`, `dealer_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qr_codes` ADD CONSTRAINT `qr_codes_booth_device_id_fkey` FOREIGN KEY (`booth_device_id`) REFERENCES `booth_devices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_master` ADD CONSTRAINT `gift_master_image_id_fkey` FOREIGN KEY (`image_id`) REFERENCES `file_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_gifts` ADD CONSTRAINT `campaign_gifts_campaign_id_dealer_id_fkey` FOREIGN KEY (`campaign_id`, `dealer_id`) REFERENCES `campaign_dealers`(`campaign_id`, `dealer_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_gifts` ADD CONSTRAINT `campaign_gifts_gift_id_fkey` FOREIGN KEY (`gift_id`) REFERENCES `gift_master`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_gifts` ADD CONSTRAINT `campaign_gifts_display_image_id_fkey` FOREIGN KEY (`display_image_id`) REFERENCES `file_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dealer_gift_inventory` ADD CONSTRAINT `dealer_gift_inventory_dealer_id_campaign_id_gift_id_fkey` FOREIGN KEY (`dealer_id`, `campaign_id`, `gift_id`) REFERENCES `campaign_gifts`(`dealer_id`, `campaign_id`, `gift_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transactions` ADD CONSTRAINT `inventory_transactions_inventory_id_fkey` FOREIGN KEY (`inventory_id`) REFERENCES `dealer_gift_inventory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transactions` ADD CONSTRAINT `inventory_transactions_spin_result_id_fkey` FOREIGN KEY (`spin_result_id`) REFERENCES `spin_results`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transactions` ADD CONSTRAINT `inventory_transactions_transfer_id_fkey` FOREIGN KEY (`transfer_id`) REFERENCES `inventory_transfers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transactions` ADD CONSTRAINT `inventory_transactions_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_from_dealer_id_fkey` FOREIGN KEY (`from_dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_to_dealer_id_fkey` FOREIGN KEY (`to_dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transfer_items` ADD CONSTRAINT `inventory_transfer_items_transfer_id_fkey` FOREIGN KEY (`transfer_id`) REFERENCES `inventory_transfers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_transfer_items` ADD CONSTRAINT `inventory_transfer_items_from_inventory_id_fkey` FOREIGN KEY (`from_inventory_id`) REFERENCES `dealer_gift_inventory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `participations` ADD CONSTRAINT `participations_campaign_id_dealer_id_fkey` FOREIGN KEY (`campaign_id`, `dealer_id`) REFERENCES `campaign_dealers`(`campaign_id`, `dealer_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `participations` ADD CONSTRAINT `participations_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_leads` ADD CONSTRAINT `customer_leads_participation_id_fkey` FOREIGN KEY (`participation_id`) REFERENCES `participations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `spin_results` ADD CONSTRAINT `spin_results_participation_id_fkey` FOREIGN KEY (`participation_id`) REFERENCES `participations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `spin_results` ADD CONSTRAINT `spin_results_inventory_id_fkey` FOREIGN KEY (`inventory_id`) REFERENCES `dealer_gift_inventory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_issuances` ADD CONSTRAINT `gift_issuances_spin_result_id_fkey` FOREIGN KEY (`spin_result_id`) REFERENCES `spin_results`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gift_issuances` ADD CONSTRAINT `gift_issuances_closed_by_id_fkey` FOREIGN KEY (`closed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `salesforce_sync_outbox` ADD CONSTRAINT `salesforce_sync_outbox_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `customer_leads`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `salesforce_sync_logs` ADD CONSTRAINT `salesforce_sync_logs_outbox_id_fkey` FOREIGN KEY (`outbox_id`) REFERENCES `salesforce_sync_outbox`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sms_delivery_logs` ADD CONSTRAINT `sms_delivery_logs_otp_verification_id_fkey` FOREIGN KEY (`otp_verification_id`) REFERENCES `otp_verifications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `file_assets` ADD CONSTRAINT `file_assets_uploaded_by_id_fkey` FOREIGN KEY (`uploaded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `branding_settings` ADD CONSTRAINT `branding_settings_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `branding_settings` ADD CONSTRAINT `branding_settings_company_logo_id_fkey` FOREIGN KEY (`company_logo_id`) REFERENCES `file_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `branding_settings` ADD CONSTRAINT `branding_settings_campaign_logo_id_fkey` FOREIGN KEY (`campaign_logo_id`) REFERENCES `file_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `branding_settings` ADD CONSTRAINT `branding_settings_banner_id_fkey` FOREIGN KEY (`banner_id`) REFERENCES `file_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_dealer_id_fkey` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma cannot express. Needs MySQL 8.0.16+ or MariaDB 10.2.1+; older MySQL ignores CHECK.
ALTER TABLE `dealer_gift_inventory`
  ADD CONSTRAINT `chk_inventory_not_negative` CHECK (`allocated` >= 0 AND `received` >= 0 AND `transfer_in` >= 0 AND `transfer_out` >= 0 AND `reserved` >= 0 AND `issued` >= 0 AND `available` >= 0),
  ADD CONSTRAINT `chk_inventory_balance` CHECK (`available` = `allocated` + `received` + `transfer_in` - `transfer_out` + `adjusted` - `reserved` - `issued`);
ALTER TABLE `inventory_transactions`
  ADD CONSTRAINT `chk_ledger_quantity` CHECK (`quantity` <> 0 AND (`type` = 'ADJUST' OR `quantity` > 0)),
  ADD CONSTRAINT `chk_ledger_after` CHECK (`available_after` >= 0 AND `reserved_after` >= 0 AND `issued_after` >= 0);
ALTER TABLE `inventory_transfer_items` ADD CONSTRAINT `chk_transfer_quantity` CHECK (`quantity` > 0);
ALTER TABLE `campaigns` ADD CONSTRAINT `chk_campaign_dates` CHECK (`ends_at` > `starts_at`);
ALTER TABLE `gift_issuances` ADD CONSTRAINT `chk_issuance_closed` CHECK ((`status` = 'RESERVED') = (`closed_at` IS NULL));
