CREATE TABLE `campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `companion_state` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`npc_template_id` text NOT NULL,
	`is_active` integer NOT NULL,
	`hp_current` integer NOT NULL,
	`hp_max` integer NOT NULL,
	`relationship_value` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`npc_template_id`) REFERENCES `npc_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `inventory_items` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`item_template_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`is_equipped` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_template_id`) REFERENCES `item_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `player_state` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`name` text NOT NULL,
	`class_id` text NOT NULL,
	`personality` text NOT NULL,
	`description` text NOT NULL,
	`scenario` text NOT NULL,
	`backstory` text NOT NULL,
	`hp_current` integer NOT NULL,
	`hp_max` integer NOT NULL,
	`level` integer NOT NULL,
	`xp_current` integer NOT NULL,
	`xp_to_next_level` integer NOT NULL,
	`strength` integer NOT NULL,
	`dexterity` integer NOT NULL,
	`constitution` integer NOT NULL,
	`intelligence` integer NOT NULL,
	`wisdom` integer NOT NULL,
	`charisma` integer NOT NULL,
	`current_location_id` text NOT NULL,
	`gold` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`class_id`) REFERENCES `class_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`current_location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_state_campaign_id_unique` ON `player_state` (`campaign_id`);--> statement-breakpoint
CREATE TABLE `quest_progress` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`quest_template_id` text NOT NULL,
	`status` text NOT NULL,
	`progress_json` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`quest_template_id`) REFERENCES `quest_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `scene_state` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`location_id` text NOT NULL,
	`active_enemies_json` text NOT NULL,
	`scene_description` text NOT NULL,
	`in_combat` integer NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `scene_state_campaign_id_unique` ON `scene_state` (`campaign_id`);--> statement-breakpoint
CREATE TABLE `turn_history` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`turn_number` integer NOT NULL,
	`player_input` text NOT NULL,
	`narration` text NOT NULL,
	`resolved_result_json` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `unlocked_skills` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`skill_template_id` text NOT NULL,
	`cooldown_remaining` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`skill_template_id`) REFERENCES `skill_templates`(`id`) ON UPDATE no action ON DELETE no action
);
