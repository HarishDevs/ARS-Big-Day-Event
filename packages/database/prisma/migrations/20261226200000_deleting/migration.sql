-- Super Admins can delete users and dealers. The audit log keeps their names, so it still says who did what.
ALTER TABLE `audit_logs` ADD COLUMN `actor_name` VARCHAR(120) NULL, ADD COLUMN `dealer_name` VARCHAR(160) NULL;
-- A transfer stays when the user who made it is deleted.
ALTER TABLE `inventory_transfers` MODIFY COLUMN `actor_user_id` CHAR(36) NULL;
