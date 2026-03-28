CREATE TABLE IF NOT EXISTS `character_cards` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`personality` text NOT NULL,
	`description` text NOT NULL,
	`scenario` text NOT NULL,
	`backstory` text NOT NULL,
	`class_id` text NOT NULL,
	`portrait_path` text,
	`source_type` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`class_id`) REFERENCES `class_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `campaign_active_character` (
	`campaign_id` text PRIMARY KEY NOT NULL,
	`character_card_id` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`character_card_id`) REFERENCES `character_cards`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `chat_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`turn_number` integer,
	`role` text NOT NULL,
	`speaker_id` text,
	`content` text NOT NULL,
	`metadata_json` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `campaign_memory_summary` (
	`campaign_id` text PRIMARY KEY NOT NULL,
	`summary_text` text NOT NULL,
	`based_on_turn_number` integer DEFAULT 0 NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action
);
