import { sql } from "drizzle-orm";
import { db } from "./client.js";

export async function ensureSchemaExtensions() {
  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS character_cards (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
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

  await db.run(
    sql.raw(
      "ALTER TABLE locations ADD COLUMN crafting_stations TEXT NOT NULL DEFAULT '[]'"
    )
  ).catch(() => undefined);
  await db.run(
    sql.raw("ALTER TABLE campaigns ADD COLUMN starred INTEGER NOT NULL DEFAULT 0")
  ).catch(() => undefined);
  await db.run(sql.raw("ALTER TABLE player_state ADD COLUMN portrait_path TEXT")).catch(
    () => undefined
  );
  await db.run(sql.raw("ALTER TABLE companion_state ADD COLUMN portrait_path TEXT")).catch(
    () => undefined
  );
  await db.run(
    sql.raw("ALTER TABLE character_cards ADD COLUMN first_message TEXT NOT NULL DEFAULT ''")
  ).catch(() => undefined);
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
}
