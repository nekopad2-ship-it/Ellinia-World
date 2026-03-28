CREATE TABLE IF NOT EXISTS `nations` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`faith` text,
	`political_identity` text,
	`capital_location_id` text,
	`summary` text,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `nations_slug_unique` ON `nations` (`slug`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `world_locations` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`location_type` text NOT NULL,
	`parent_location_id` text,
	`nation_id` text,
	`safety` text,
	`is_special_access` integer DEFAULT 0 NOT NULL,
	`is_discoverable` integer DEFAULT 1 NOT NULL,
	`is_unlocked_by_default` integer DEFAULT 0 NOT NULL,
	`summary` text,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`parent_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`nation_id`) REFERENCES `nations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `world_locations_slug_unique` ON `world_locations` (`slug`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `world_locations_parent_idx` ON `world_locations` (`parent_location_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `world_locations_nation_idx` ON `world_locations` (`nation_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `world_locations_type_idx` ON `world_locations` (`location_type`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `location_facilities` (
	`id` text PRIMARY KEY NOT NULL,
	`location_id` text NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`facility_type` text NOT NULL,
	`operator_npc_template_id` text,
	`is_shop_capable` integer DEFAULT 0 NOT NULL,
	`summary` text,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`operator_npc_template_id`) REFERENCES `npc_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `location_facilities_slug_unique` ON `location_facilities` (`slug`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `location_facilities_location_idx` ON `location_facilities` (`location_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `location_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`from_location_id` text NOT NULL,
	`to_location_id` text NOT NULL,
	`route_type` text NOT NULL,
	`base_travel_time` text,
	`travel_danger` text,
	`travel_cost_hint` text,
	`access_rule` text DEFAULT 'open' NOT NULL,
	`is_bidirectional` integer DEFAULT 1 NOT NULL,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`from_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `location_connections_from_idx` ON `location_connections` (`from_location_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `location_connections_to_idx` ON `location_connections` (`to_location_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `location_connections_edge_unique` ON `location_connections` (`from_location_id`,`to_location_id`,`route_type`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `dungeon_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`entry_location_id` text,
	`region_location_id` text,
	`danger_tier` text,
	`boss_monster_template_id` text,
	`is_special_access` integer DEFAULT 0 NOT NULL,
	`summary` text,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`entry_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`region_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`boss_monster_template_id`) REFERENCES `monster_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `dungeon_templates_slug_unique` ON `dungeon_templates` (`slug`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `dungeon_templates_entry_idx` ON `dungeon_templates` (`entry_location_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `dungeon_templates_region_idx` ON `dungeon_templates` (`region_location_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `location_access_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`rule_type` text NOT NULL,
	`target_world_location_id` text,
	`target_location_connection_id` text,
	`target_dungeon_template_id` text,
	`required_quest_template_id` text,
	`required_rank` text,
	`required_item_template_id` text,
	`required_follower_template_id` text,
	`required_companion_template_id` text,
	`event_key` text,
	`is_active` integer DEFAULT 1 NOT NULL,
	`config_json` text DEFAULT '{}' NOT NULL,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`target_world_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_location_connection_id`) REFERENCES `location_connections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_dungeon_template_id`) REFERENCES `dungeon_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`required_quest_template_id`) REFERENCES `quest_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`required_item_template_id`) REFERENCES `item_templates`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `location_access_rules_exactly_one_target` CHECK((
		(CASE WHEN `target_world_location_id` IS NOT NULL THEN 1 ELSE 0 END) +
		(CASE WHEN `target_location_connection_id` IS NOT NULL THEN 1 ELSE 0 END) +
		(CASE WHEN `target_dungeon_template_id` IS NOT NULL THEN 1 ELSE 0 END)
	) = 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `location_access_rules_target_location_idx` ON `location_access_rules` (`target_world_location_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `location_access_rules_target_connection_idx` ON `location_access_rules` (`target_location_connection_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `location_access_rules_target_dungeon_idx` ON `location_access_rules` (`target_dungeon_template_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `monster_habitats` (
	`id` text PRIMARY KEY NOT NULL,
	`monster_template_id` text NOT NULL,
	`world_location_id` text,
	`dungeon_template_id` text,
	`spawn_weight` integer DEFAULT 1 NOT NULL,
	`spawn_mode` text DEFAULT 'ambient' NOT NULL,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`monster_template_id`) REFERENCES `monster_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`world_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`dungeon_template_id`) REFERENCES `dungeon_templates`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `monster_habitats_exactly_one_target` CHECK((
		(CASE WHEN `world_location_id` IS NOT NULL THEN 1 ELSE 0 END) +
		(CASE WHEN `dungeon_template_id` IS NOT NULL THEN 1 ELSE 0 END)
	) = 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `monster_habitats_monster_idx` ON `monster_habitats` (`monster_template_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `monster_habitats_location_idx` ON `monster_habitats` (`world_location_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `monster_habitats_dungeon_idx` ON `monster_habitats` (`dungeon_template_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `monster_habitats_monster_location_unique` ON `monster_habitats` (`monster_template_id`,`world_location_id`,`dungeon_template_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `companion_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`npc_template_id` text NOT NULL,
	`recruitment_type` text DEFAULT 'permanent' NOT NULL,
	`is_recruitable` integer DEFAULT 1 NOT NULL,
	`default_relationship_value` integer DEFAULT 0 NOT NULL,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`npc_template_id`) REFERENCES `npc_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `companion_templates_npc_unique` ON `companion_templates` (`npc_template_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `follower_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`npc_template_id` text,
	`name` text NOT NULL,
	`follower_type` text DEFAULT 'temporary_contract' NOT NULL,
	`recruitment_trigger` text,
	`default_duration_turns` integer,
	`is_combat_capable` integer DEFAULT 1 NOT NULL,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`npc_template_id`) REFERENCES `npc_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `follower_templates_npc_idx` ON `follower_templates` (`npc_template_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `shop_nodes` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`location_id` text NOT NULL,
	`facility_id` text,
	`shop_type` text NOT NULL,
	`service_model` text DEFAULT 'mixed' NOT NULL,
	`currency` text DEFAULT 'mesos' NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`facility_id`) REFERENCES `location_facilities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `shop_nodes_slug_unique` ON `shop_nodes` (`slug`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `shop_nodes_location_idx` ON `shop_nodes` (`location_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `shop_nodes_facility_idx` ON `shop_nodes` (`facility_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `shop_stock_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_node_id` text NOT NULL,
	`stock_type` text DEFAULT 'item' NOT NULL,
	`item_template_id` text,
	`service_key` text,
	`price_mesos` integer NOT NULL,
	`stock_limit` integer,
	`restock_policy` text DEFAULT 'static' NOT NULL,
	`is_starter_slice` integer DEFAULT 0 NOT NULL,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`shop_node_id`) REFERENCES `shop_nodes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_template_id`) REFERENCES `item_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `shop_stock_templates_shop_idx` ON `shop_stock_templates` (`shop_node_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `shop_stock_templates_item_idx` ON `shop_stock_templates` (`item_template_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `festival_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`season` text DEFAULT 'all' NOT NULL,
	`scope` text DEFAULT 'continent' NOT NULL,
	`location_id` text,
	`summary` text NOT NULL,
	`mechanical_hooks_json` text DEFAULT '[]' NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `festival_templates_slug_unique` ON `festival_templates` (`slug`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `festival_templates_location_idx` ON `festival_templates` (`location_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `weather_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`season` text DEFAULT 'all' NOT NULL,
	`region_location_id` text,
	`rule` text NOT NULL,
	`mechanical_hooks_json` text DEFAULT '[]' NOT NULL,
	`severity` text DEFAULT 'normal' NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`region_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `weather_rules_region_idx` ON `weather_rules` (`region_location_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `economy_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`scope_type` text NOT NULL,
	`nation_id` text,
	`location_id` text,
	`shop_node_id` text,
	`rule_type` text NOT NULL,
	`summary` text NOT NULL,
	`parameters_json` text DEFAULT '{}' NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`nation_id`) REFERENCES `nations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`shop_node_id`) REFERENCES `shop_nodes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `economy_rules_nation_idx` ON `economy_rules` (`nation_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `economy_rules_location_idx` ON `economy_rules` (`location_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `economy_rules_shop_idx` ON `economy_rules` (`shop_node_id`);
--> statement-breakpoint
ALTER TABLE `player_state` ADD COLUMN `mesos` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `quest_templates` ADD COLUMN `quest_kind` text DEFAULT 'combat' NOT NULL;
--> statement-breakpoint
ALTER TABLE `quest_templates` ADD COLUMN `is_repeatable` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `quest_templates` ADD COLUMN `repeat_cooldown_hours` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `quest_templates` ADD COLUMN `recommended_rank` text;
--> statement-breakpoint
ALTER TABLE `quest_templates` ADD COLUMN `recommended_party_size` integer;
--> statement-breakpoint
ALTER TABLE `quest_templates` ADD COLUMN `reward_mesos` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `quest_templates` ADD COLUMN `reward_unlock_location_id` text REFERENCES `world_locations`(`id`);
--> statement-breakpoint
ALTER TABLE `quest_templates` ADD COLUMN `involves_followers` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `quest_templates` ADD COLUMN `template_payload_json` text DEFAULT '{}' NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `quest_objective_steps` (
	`id` text PRIMARY KEY NOT NULL,
	`quest_template_id` text NOT NULL,
	`step_index` integer NOT NULL,
	`step_type` text NOT NULL,
	`target_monster_template_id` text,
	`target_npc_template_id` text,
	`target_world_location_id` text,
	`target_dungeon_template_id` text,
	`target_item_template_id` text,
	`required_count` integer DEFAULT 1 NOT NULL,
	`completion_mode` text DEFAULT 'all' NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`quest_template_id`) REFERENCES `quest_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_monster_template_id`) REFERENCES `monster_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_npc_template_id`) REFERENCES `npc_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_world_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_dungeon_template_id`) REFERENCES `dungeon_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_item_template_id`) REFERENCES `item_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `quest_objective_steps_quest_step_unique` ON `quest_objective_steps` (`quest_template_id`,`step_index`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `quest_objective_steps_quest_idx` ON `quest_objective_steps` (`quest_template_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `quest_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`quest_template_id` text NOT NULL,
	`run_index` integer NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`accepted_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`completed_at` text,
	`failed_at` text,
	`source` text DEFAULT 'legacy' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`quest_template_id`) REFERENCES `quest_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `quest_runs_campaign_template_run_unique` ON `quest_runs` (`campaign_id`,`quest_template_id`,`run_index`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `quest_runs_campaign_status_idx` ON `quest_runs` (`campaign_id`,`status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `campaign_quest_states` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`quest_run_id` text NOT NULL,
	`quest_template_id` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`current_step_index` integer DEFAULT 0 NOT NULL,
	`progress_summary_json` text DEFAULT '{}' NOT NULL,
	`reward_state` text DEFAULT 'pending' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`quest_run_id`) REFERENCES `quest_runs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`quest_template_id`) REFERENCES `quest_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `campaign_quest_states_run_unique` ON `campaign_quest_states` (`quest_run_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `campaign_quest_states_campaign_status_idx` ON `campaign_quest_states` (`campaign_id`,`status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `campaign_quest_step_states` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`quest_run_id` text NOT NULL,
	`quest_objective_step_id` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`progress_count` integer DEFAULT 0 NOT NULL,
	`progress_data_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`quest_run_id`) REFERENCES `quest_runs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`quest_objective_step_id`) REFERENCES `quest_objective_steps`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `campaign_quest_step_states_run_step_unique` ON `campaign_quest_step_states` (`quest_run_id`,`quest_objective_step_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `campaign_quest_step_states_campaign_idx` ON `campaign_quest_step_states` (`campaign_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `campaign_location_unlocks` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`world_location_id` text NOT NULL,
	`unlock_status` text DEFAULT 'locked' NOT NULL,
	`discovered_at` text,
	`unlocked_at` text,
	`source` text,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`world_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `campaign_location_unlocks_campaign_location_unique` ON `campaign_location_unlocks` (`campaign_id`,`world_location_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `campaign_location_unlocks_campaign_status_idx` ON `campaign_location_unlocks` (`campaign_id`,`unlock_status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `campaign_world_events` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`event_type` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`target_world_location_id` text,
	`target_location_connection_id` text,
	`target_dungeon_template_id` text,
	`starts_at` text,
	`ends_at` text,
	`resolved_at` text,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_world_location_id`) REFERENCES `world_locations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_location_connection_id`) REFERENCES `location_connections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_dungeon_template_id`) REFERENCES `dungeon_templates`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `campaign_world_events_exactly_one_target` CHECK((
		(CASE WHEN `target_world_location_id` IS NOT NULL THEN 1 ELSE 0 END) +
		(CASE WHEN `target_location_connection_id` IS NOT NULL THEN 1 ELSE 0 END) +
		(CASE WHEN `target_dungeon_template_id` IS NOT NULL THEN 1 ELSE 0 END)
	) = 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `campaign_world_events_campaign_status_idx` ON `campaign_world_events` (`campaign_id`,`status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `campaign_follower_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`follower_template_id` text NOT NULL,
	`npc_template_id` text,
	`assignment_status` text DEFAULT 'offered' NOT NULL,
	`assigned_at` text,
	`released_at` text,
	`expires_at` text,
	`assignment_source` text,
	`contract_terms_json` text DEFAULT '{}' NOT NULL,
	`notes` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`follower_template_id`) REFERENCES `follower_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`npc_template_id`) REFERENCES `npc_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `campaign_follower_assignments_campaign_status_idx` ON `campaign_follower_assignments` (`campaign_id`,`assignment_status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `campaign_follower_assignments_campaign_follower_idx` ON `campaign_follower_assignments` (`campaign_id`,`follower_template_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `campaign_companion_states` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`companion_template_id` text NOT NULL,
	`npc_template_id` text NOT NULL,
	`state_status` text DEFAULT 'available' NOT NULL,
	`is_active` integer DEFAULT 0 NOT NULL,
	`hp_current` integer DEFAULT 0 NOT NULL,
	`hp_max` integer DEFAULT 0 NOT NULL,
	`relationship_value` integer DEFAULT 0 NOT NULL,
	`portrait_path` text,
	`joined_at` text,
	`left_at` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`companion_template_id`) REFERENCES `companion_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`npc_template_id`) REFERENCES `npc_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `campaign_companion_states_campaign_companion_unique` ON `campaign_companion_states` (`campaign_id`,`companion_template_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `campaign_companion_states_campaign_status_idx` ON `campaign_companion_states` (`campaign_id`,`state_status`);
--> statement-breakpoint
UPDATE `player_state`
SET `mesos` = COALESCE(`gold`, 0);
--> statement-breakpoint
INSERT OR IGNORE INTO `companion_templates` (
	`id`,
	`npc_template_id`,
	`recruitment_type`,
	`is_recruitable`,
	`default_relationship_value`,
	`notes`,
	`created_at`,
	`updated_at`
)
SELECT
	'legacy-companion-template-' || nt.`id`,
	nt.`id`,
	'permanent',
	1,
	0,
	'Auto-generated from npc_templates.is_companion during Phase 1 rollout.',
	COALESCE(nt.`created_at`, CURRENT_TIMESTAMP),
	CURRENT_TIMESTAMP
FROM `npc_templates` nt
WHERE nt.`is_companion` = 1;
--> statement-breakpoint
INSERT OR IGNORE INTO `campaign_companion_states` (
	`id`,
	`campaign_id`,
	`companion_template_id`,
	`npc_template_id`,
	`state_status`,
	`is_active`,
	`hp_current`,
	`hp_max`,
	`relationship_value`,
	`portrait_path`,
	`joined_at`,
	`left_at`,
	`created_at`,
	`updated_at`
)
SELECT
	'legacy-campaign-companion-state-' || cs.`id`,
	cs.`campaign_id`,
	ct.`id`,
	cs.`npc_template_id`,
	CASE
		WHEN cs.`hp_current` <= 0 THEN 'downed'
		WHEN cs.`is_active` = 1 THEN 'active'
		ELSE 'inactive'
	END,
	cs.`is_active`,
	cs.`hp_current`,
	cs.`hp_max`,
	cs.`relationship_value`,
	NULL,
	cs.`created_at`,
	CASE
		WHEN cs.`is_active` = 0 THEN cs.`updated_at`
		ELSE NULL
	END,
	COALESCE(cs.`created_at`, CURRENT_TIMESTAMP),
	COALESCE(cs.`updated_at`, CURRENT_TIMESTAMP)
FROM `companion_state` cs
INNER JOIN `companion_templates` ct ON ct.`npc_template_id` = cs.`npc_template_id`;
--> statement-breakpoint
INSERT OR IGNORE INTO `quest_runs` (
	`id`,
	`campaign_id`,
	`quest_template_id`,
	`run_index`,
	`status`,
	`accepted_at`,
	`completed_at`,
	`failed_at`,
	`source`,
	`created_at`,
	`updated_at`
)
SELECT
	'legacy-quest-run-' || qp.`id`,
	qp.`campaign_id`,
	qp.`quest_template_id`,
	ROW_NUMBER() OVER (
		PARTITION BY qp.`campaign_id`, qp.`quest_template_id`
		ORDER BY qp.`created_at`, qp.`id`
	),
	CASE
		WHEN qp.`status` = 'active' THEN 'active'
		WHEN qp.`status` = 'completed' THEN 'completed'
		WHEN qp.`status` = 'failed' THEN 'failed'
		ELSE 'abandoned'
	END,
	COALESCE(qp.`created_at`, CURRENT_TIMESTAMP),
	CASE WHEN qp.`status` = 'completed' THEN qp.`updated_at` ELSE NULL END,
	CASE WHEN qp.`status` = 'failed' THEN qp.`updated_at` ELSE NULL END,
	'legacy-quest_progress',
	COALESCE(qp.`created_at`, CURRENT_TIMESTAMP),
	COALESCE(qp.`updated_at`, CURRENT_TIMESTAMP)
FROM `quest_progress` qp;
--> statement-breakpoint
INSERT OR IGNORE INTO `campaign_quest_states` (
	`id`,
	`campaign_id`,
	`quest_run_id`,
	`quest_template_id`,
	`status`,
	`current_step_index`,
	`progress_summary_json`,
	`reward_state`,
	`created_at`,
	`updated_at`
)
SELECT
	'legacy-campaign-quest-state-' || qp.`id`,
	qp.`campaign_id`,
	qr.`id`,
	qp.`quest_template_id`,
	CASE
		WHEN qp.`status` = 'active' THEN 'active'
		WHEN qp.`status` = 'completed' THEN 'completed'
		WHEN qp.`status` = 'failed' THEN 'failed'
		ELSE 'abandoned'
	END,
	0,
	COALESCE(qp.`progress_json`, '{}'),
	CASE
		WHEN qp.`status` = 'completed' THEN 'available'
		ELSE 'pending'
	END,
	COALESCE(qp.`created_at`, CURRENT_TIMESTAMP),
	COALESCE(qp.`updated_at`, CURRENT_TIMESTAMP)
FROM `quest_progress` qp
INNER JOIN `quest_runs` qr ON qr.`id` = 'legacy-quest-run-' || qp.`id`;
