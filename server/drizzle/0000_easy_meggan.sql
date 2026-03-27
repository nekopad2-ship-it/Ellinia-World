CREATE TABLE `class_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`base_ac` integer NOT NULL,
	`primary_attack_stat` text NOT NULL,
	`attack_bonus` integer NOT NULL,
	`is_support` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `item_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`item_type` text NOT NULL,
	`damage_base` integer,
	`damage_stat` text,
	`ac_bonus` integer,
	`effect_json` text,
	`value` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `locations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`is_safe` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `monster_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`hp` integer NOT NULL,
	`ac` integer NOT NULL,
	`attack_bonus` integer NOT NULL,
	`damage_base` integer NOT NULL,
	`damage_stat` text NOT NULL,
	`xp_reward` integer NOT NULL,
	`loot_table_json` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `npc_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`personality` text NOT NULL,
	`scenario` text NOT NULL,
	`backstory` text NOT NULL,
	`class_id` text NOT NULL,
	`is_companion` integer NOT NULL,
	`hp` integer NOT NULL,
	`ac` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`class_id`) REFERENCES `class_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `quest_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`quest_type` text NOT NULL,
	`objective_json` text NOT NULL,
	`xp_reward` integer NOT NULL,
	`item_reward_id` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`item_reward_id`) REFERENCES `item_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `recipe_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`output_item_id` text NOT NULL,
	`output_quantity` integer NOT NULL,
	`ingredients_json` text NOT NULL,
	`required_class` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`output_item_id`) REFERENCES `item_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`required_class`) REFERENCES `class_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `skill_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`class_id` text NOT NULL,
	`cooldown_rounds` integer NOT NULL,
	`damage_base` integer NOT NULL,
	`damage_stat` text NOT NULL,
	`effect_type` text NOT NULL,
	`effect_duration_rounds` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`class_id`) REFERENCES `class_templates`(`id`) ON UPDATE no action ON DELETE no action
);
