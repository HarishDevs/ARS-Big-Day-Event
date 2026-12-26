-- Pictures move into the database: the host does not promise to keep files.
ALTER TABLE `file_assets` DROP COLUMN `storage_key`;

CREATE TABLE `file_contents` (
    `file_id` CHAR(36) NOT NULL,
    `bytes` MEDIUMBLOB NOT NULL,

    PRIMARY KEY (`file_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `file_contents` ADD CONSTRAINT `file_contents_file_id_fkey` FOREIGN KEY (`file_id`) REFERENCES `file_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
