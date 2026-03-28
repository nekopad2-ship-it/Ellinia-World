ALTER TABLE `character_cards` ADD COLUMN `first_message` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `character_cards` ADD COLUMN `example_messages` text NOT NULL DEFAULT '[]';
