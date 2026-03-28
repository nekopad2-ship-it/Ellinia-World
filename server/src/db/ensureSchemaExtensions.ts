import { sql } from "drizzle-orm";
import { db } from "./client.js";

export async function ensureSchemaExtensions() {
  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS character_cards (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      library_label TEXT,
      personality TEXT NOT NULL,
      description TEXT NOT NULL,
      scenario TEXT NOT NULL,
      backstory TEXT NOT NULL,
      first_message TEXT NOT NULL DEFAULT '',
      example_messages TEXT NOT NULL DEFAULT '[]',
      class_id TEXT NOT NULL,
      portrait_path TEXT,
      source_type TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `));

  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS campaign_active_character (
      campaign_id TEXT PRIMARY KEY,
      character_card_id TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `));

  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL,
      turn_number INTEGER,
      role TEXT NOT NULL,
      speaker_id TEXT,
      content TEXT NOT NULL,
      metadata_json TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `));

  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS campaign_memory_summary (
      campaign_id TEXT PRIMARY KEY,
      summary_text TEXT NOT NULL,
      based_on_turn_number INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `));

  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS recipe_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      station TEXT NOT NULL,
      required_class_id TEXT NOT NULL,
      ingredients_json TEXT NOT NULL,
      output_item_template_id TEXT NOT NULL,
      output_quantity INTEGER NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `));

  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS api_providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      base_url TEXT NOT NULL,
      provider_type TEXT NOT NULL,
      api_key_env_var TEXT NOT NULL,
      models_endpoint TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `));

  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `));

  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS prompt_presets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      system_prompt TEXT NOT NULL,
      instruction_format TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `));

  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS persona_profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      personality TEXT NOT NULL,
      description TEXT NOT NULL,
      scenario TEXT NOT NULL,
      backstory TEXT NOT NULL,
      class_id TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `));

  await db.run(
    sql.raw(
      "ALTER TABLE locations ADD COLUMN crafting_stations TEXT NOT NULL DEFAULT '[]'"
    )
  ).catch(() => undefined);
  await db.run(
    sql.raw("ALTER TABLE locations ADD COLUMN rest_eligible INTEGER NOT NULL DEFAULT 0")
  ).catch(() => undefined);
  await db.run(
    sql.raw("ALTER TABLE campaigns ADD COLUMN starred INTEGER NOT NULL DEFAULT 0")
  ).catch(() => undefined);
  await db.run(
    sql.raw("ALTER TABLE campaigns ADD COLUMN active_preset_id TEXT")
  ).catch(() => undefined);
  await db.run(
    sql.raw("ALTER TABLE campaigns ADD COLUMN character_card_id TEXT")
  ).catch(() => undefined);
  await db.run(sql.raw("ALTER TABLE campaigns ADD COLUMN persona_id TEXT")).catch(
    () => undefined
  );
  await db.run(sql.raw("ALTER TABLE player_state ADD COLUMN portrait_path TEXT")).catch(
    () => undefined
  );
  await db.run(sql.raw("ALTER TABLE player_state ADD COLUMN mesos INTEGER NOT NULL DEFAULT 0")).catch(
    () => undefined
  );
  await db.run(sql.raw("UPDATE player_state SET mesos = COALESCE(mesos, gold, 0)")).catch(
    () => undefined
  );
  await db.run(sql.raw("ALTER TABLE companion_state ADD COLUMN portrait_path TEXT")).catch(
    () => undefined
  );
  await db.run(
    sql.raw("ALTER TABLE character_cards ADD COLUMN first_message TEXT NOT NULL DEFAULT ''")
  ).catch(() => undefined);
  await db.run(sql.raw("ALTER TABLE character_cards ADD COLUMN library_label TEXT")).catch(
    () => undefined
  );
  await db.run(
    sql.raw("ALTER TABLE character_cards ADD COLUMN example_messages TEXT NOT NULL DEFAULT '[]'")
  ).catch(() => undefined);

  await db.run(sql.raw("ALTER TABLE recipe_templates ADD COLUMN station TEXT")).catch(
    () => undefined
  );
  await db.run(
    sql.raw("ALTER TABLE recipe_templates ADD COLUMN required_class_id TEXT")
  ).catch(() => undefined);
  await db.run(
    sql.raw("ALTER TABLE recipe_templates ADD COLUMN output_item_template_id TEXT")
  ).catch(() => undefined);
  await db.run(sql.raw("ALTER TABLE recipe_templates ADD COLUMN description TEXT")).catch(
    () => undefined
  );

  await db.run(
    sql.raw(`
      UPDATE recipe_templates
      SET required_class_id = required_class
      WHERE required_class_id IS NULL
        AND required_class IS NOT NULL
    `)
  ).catch(() => undefined);

  await db.run(
    sql.raw(`
      UPDATE recipe_templates
      SET output_item_template_id = output_item_id
      WHERE output_item_template_id IS NULL
        AND output_item_id IS NOT NULL
    `)
  ).catch(() => undefined);

  await db.run(
    sql.raw(`
      UPDATE recipe_templates
      SET station = 'forge'
      WHERE station IS NULL OR station = ''
    `)
  ).catch(() => undefined);

  await db.run(
    sql.raw(`
      UPDATE recipe_templates
      SET description = 'A crafted item.'
      WHERE description IS NULL OR description = ''
    `)
  ).catch(() => undefined);
  await db.run(
    sql.raw(
      "ALTER TABLE scene_state ADD COLUMN phase TEXT NOT NULL DEFAULT 'town'"
    )
  ).catch(() => undefined);
  await db.run(
    sql.raw(
      "ALTER TABLE scene_state ADD COLUMN available_actions_json TEXT NOT NULL DEFAULT '[]'"
    )
  ).catch(() => undefined);
  await db.run(
    sql.raw(
      "ALTER TABLE scene_state ADD COLUMN talk_action_label TEXT NOT NULL DEFAULT 'Talk'"
    )
  ).catch(() => undefined);

  await db.run(
    sql.raw(`
      UPDATE locations
      SET rest_eligible = CASE
        WHEN id IN ('henesys-town') THEN 1
        ELSE coalesce(rest_eligible, 0)
      END
    `)
  ).catch(() => undefined);

  await db.run(
    sql.raw(`
      UPDATE campaigns
      SET character_card_id = (
        SELECT cac.character_card_id
        FROM campaign_active_character cac
        WHERE cac.campaign_id = campaigns.id
      )
      WHERE character_card_id IS NULL
        AND EXISTS (
          SELECT 1
          FROM campaign_active_character cac
          WHERE cac.campaign_id = campaigns.id
        )
    `)
  ).catch(() => undefined);

  await db.run(
    sql.raw(`
      INSERT INTO persona_profiles (
        id,
        name,
        personality,
        description,
        scenario,
        backstory,
        class_id
      )
      SELECT
        'migrated-' || ps.campaign_id,
        ps.name,
        ps.personality,
        ps.description,
        ps.scenario,
        ps.backstory,
        ps.class_id
      FROM player_state ps
      JOIN campaigns c ON c.id = ps.campaign_id
      WHERE c.persona_id IS NULL
      ON CONFLICT(id) DO NOTHING
    `)
  ).catch(() => undefined);

  await db.run(
    sql.raw(`
      UPDATE campaigns
      SET persona_id = 'migrated-' || campaigns.id
      WHERE persona_id IS NULL
        AND EXISTS (
          SELECT 1
          FROM player_state ps
          WHERE ps.campaign_id = campaigns.id
        )
    `)
  ).catch(() => undefined);
}
