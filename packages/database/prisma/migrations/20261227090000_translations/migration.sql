-- Texts typed by staff, in the other languages of the customer pages. Empty means: show the English text.
ALTER TABLE `campaigns` ADD COLUMN `translations` JSON NULL;
ALTER TABLE `gift_master` ADD COLUMN `translations` JSON NULL;
ALTER TABLE `branding_settings` ADD COLUMN `translations` JSON NULL;
