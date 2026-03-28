CREATE TABLE IF NOT EXISTS `persona_profiles` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `personality` text NOT NULL,
  `description` text NOT NULL,
  `scenario` text NOT NULL,
  `backstory` text NOT NULL,
  `class_id` text NOT NULL,
  `created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  `updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (`class_id`) REFERENCES `class_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `campaigns` ADD COLUMN `character_card_id` text;
--> statement-breakpoint
ALTER TABLE `campaigns` ADD COLUMN `persona_id` text;
--> statement-breakpoint
UPDATE `campaigns`
SET `character_card_id` = (
  SELECT `character_card_id`
  FROM `campaign_active_character`
  WHERE `campaign_active_character`.`campaign_id` = `campaigns`.`id`
)
WHERE `character_card_id` IS NULL
  AND EXISTS (
    SELECT 1
    FROM `campaign_active_character`
    WHERE `campaign_active_character`.`campaign_id` = `campaigns`.`id`
  );
--> statement-breakpoint
INSERT INTO `persona_profiles` (
  `id`,
  `name`,
  `personality`,
  `description`,
  `scenario`,
  `backstory`,
  `class_id`
)
SELECT
  'migrated-' || ps.`campaign_id`,
  ps.`name`,
  ps.`personality`,
  ps.`description`,
  ps.`scenario`,
  ps.`backstory`,
  ps.`class_id`
FROM `player_state` ps
JOIN `campaigns` c ON c.`id` = ps.`campaign_id`
WHERE c.`persona_id` IS NULL
ON CONFLICT(`id`) DO NOTHING;
--> statement-breakpoint
UPDATE `campaigns`
SET `persona_id` = 'migrated-' || `campaigns`.`id`
WHERE `persona_id` IS NULL
  AND EXISTS (
    SELECT 1
    FROM `player_state` ps
    WHERE ps.`campaign_id` = `campaigns`.`id`
  );
