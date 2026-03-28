import "dotenv/config";
import { sql } from "drizzle-orm";
import { db } from "./client.js";
import {
  classTemplates,
  itemTemplates,
  monsterTemplates,
  npcTemplates,
  questTemplates,
  skillTemplates
} from "./schema.js";

async function ensureSchemaExtensions() {
  await db.run(sql.raw(`
    CREATE TABLE IF NOT EXISTS character_cards (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      personality TEXT NOT NULL,
      description TEXT NOT NULL,
      scenario TEXT NOT NULL,
      backstory TEXT NOT NULL,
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

async function seedClasses() {
  await db
    .insert(classTemplates)
    .values([
      {
        id: "fighter",
        name: "Fighter",
        description: "Frontline martial class focused on strength and durability.",
        baseAc: 16,
        primaryAttackStat: "str",
        attackBonus: 3,
        isSupport: false
      },
      {
        id: "rogue",
        name: "Rogue",
        description: "Agile striker that relies on precision and speed.",
        baseAc: 13,
        primaryAttackStat: "dex",
        attackBonus: 2,
        isSupport: false
      },
      {
        id: "wizard",
        name: "Wizard",
        description: "Arcane caster with fragile defenses and high intellect scaling.",
        baseAc: 11,
        primaryAttackStat: "int",
        attackBonus: 2,
        isSupport: false
      },
      {
        id: "cleric",
        name: "Cleric",
        description: "Faith-driven class balancing support and disciplined offense.",
        baseAc: 14,
        primaryAttackStat: "wis",
        attackBonus: 1,
        isSupport: false
      },
      {
        id: "merchant",
        name: "Merchant",
        description: "Trade-focused support class specialized in logistics and economy.",
        baseAc: 10,
        primaryAttackStat: "none",
        attackBonus: 0,
        isSupport: true
      },
      {
        id: "blacksmith",
        name: "Blacksmith",
        description: "Crafting-focused support class with forging expertise.",
        baseAc: 10,
        primaryAttackStat: "none",
        attackBonus: 0,
        isSupport: true
      },
      {
        id: "alchemist",
        name: "Alchemist",
        description: "Formula-based caster using concoctions and intellect scaling.",
        baseAc: 11,
        primaryAttackStat: "int",
        attackBonus: 2,
        isSupport: false
      }
    ])
    .onConflictDoNothing();
}

async function seedMonsters() {
  await db
    .insert(monsterTemplates)
    .values([
      {
        id: "orange-mushroom",
        name: "Orange Mushroom",
        description:
          "A timid starter monster with short hops and weak bump attacks.",
        hp: 16,
        ac: 10,
        attackBonus: 1,
        damageBase: 3,
        damageStat: "str",
        xpReward: 20,
        lootTableJson: JSON.stringify([
          { itemId: "mushroom-cap", chance: 0.75, min: 1, max: 2 }
        ])
      },
      {
        id: "pig",
        name: "Pig",
        description:
          "A stubborn beast with tougher hide than mushrooms and blunt rushes.",
        hp: 22,
        ac: 11,
        attackBonus: 1,
        damageBase: 4,
        damageStat: "str",
        xpReward: 28,
        lootTableJson: JSON.stringify([
          { itemId: "pig-ear", chance: 0.7, min: 1, max: 2 }
        ])
      },
      {
        id: "ribbon-pig",
        name: "Ribbon Pig",
        description:
          "A faster, fiercer pig variant with better defense and heavier hits.",
        hp: 28,
        ac: 12,
        attackBonus: 2,
        damageBase: 5,
        damageStat: "str",
        xpReward: 40,
        lootTableJson: JSON.stringify([
          { itemId: "ribbon", chance: 0.8, min: 1, max: 2 },
          { itemId: "pig-ear", chance: 0.35, min: 1, max: 1 }
        ])
      },
      {
        id: "green-slime",
        name: "Green Slime",
        description:
          "A gelatinous monster with low armor, high stamina, and slowing residue.",
        hp: 30,
        ac: 9,
        attackBonus: 2,
        damageBase: 4,
        damageStat: "str",
        xpReward: 36,
        lootTableJson: JSON.stringify([
          { itemId: "slime-gel", chance: 0.85, min: 1, max: 2 },
          { statusOnHit: "slowed", chance: 0.25, durationRounds: 2 }
        ])
      }
    ])
    .onConflictDoNothing();
}

async function seedSkills() {
  await db
    .insert(skillTemplates)
    .values([
      {
        id: "fighter-power-strike",
        name: "Power Strike",
        description: "A heavy committed blow that crushes through defenses.",
        classId: "fighter",
        cooldownRounds: 2,
        damageBase: 10,
        damageStat: "str",
        effectType: "damage",
        effectDurationRounds: 0
      },
      {
        id: "fighter-shield-bash",
        name: "Shield Bash",
        description: "A concussive slam that leaves the target stunned.",
        classId: "fighter",
        cooldownRounds: 3,
        damageBase: 2,
        damageStat: "str",
        effectType: "debuff",
        effectDurationRounds: 1
      }
    ])
    .onConflictDoUpdate({
      target: skillTemplates.id,
      set: {
        name: sql`excluded.name`,
        description: sql`excluded.description`,
        classId: sql`excluded.class_id`,
        cooldownRounds: sql`excluded.cooldown_rounds`,
        damageBase: sql`excluded.damage_base`,
        damageStat: sql`excluded.damage_stat`,
        effectType: sql`excluded.effect_type`,
        effectDurationRounds: sql`excluded.effect_duration_rounds`
      }
    });
}

async function seedLocations() {
  await db.run(sql.raw(`
    INSERT INTO locations (id, name, description, is_safe, crafting_stations)
    VALUES
      ('henesys-town', 'Henesys Town', 'A bustling starter hub with shops, board postings, and safe rest spots.', 1, '["forge","alchemy-table"]'),
      ('adventurers-guild', 'Adventurer''s Guild', 'The mission board and registration hall for local adventurers.', 1, '[]'),
      ('henesys-outskirts', 'Henesys Outskirts', 'Roadside grasslands where beginner monsters roam and escorts are risky.', 0, '[]')
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      is_safe = excluded.is_safe,
      crafting_stations = excluded.crafting_stations
  `));
}

async function seedRecipes() {
  await db.run(sql.raw(`
    INSERT INTO recipe_templates (
      id,
      name,
      station,
      required_class,
      required_class_id,
      ingredients_json,
      output_item_id,
      output_item_template_id,
      output_quantity,
      description
    )
    VALUES
      (
        'iron-dagger',
        'Iron Dagger',
        'forge',
        'blacksmith',
        'blacksmith',
        '[{"itemTemplateId":"pig-ear","quantity":2},{"itemTemplateId":"mushroom-cap","quantity":1}]',
        'bronze-dagger',
        'bronze-dagger',
        1,
        'A short blade hammered from salvaged iron, rough but serviceable.'
      ),
      (
        'reinforced-leather',
        'Reinforced Leather Armor',
        'forge',
        'blacksmith',
        'blacksmith',
        '[{"itemTemplateId":"ribbon","quantity":3},{"itemTemplateId":"pig-ear","quantity":2}]',
        'leather-armor',
        'leather-armor',
        1,
        'Leather panels stitched with ribbon cord. Better than nothing.'
      ),
      (
        'healing-draught',
        'Healing Draught',
        'alchemy-table',
        'alchemist',
        'alchemist',
        '[{"itemTemplateId":"mushroom-cap","quantity":2},{"itemTemplateId":"slime-gel","quantity":1}]',
        'healing-potion',
        'healing-potion',
        2,
        'A basic restorative. Tastes like wet bark and regret.'
      ),
      (
        'antidote-brew',
        'Antidote Brew',
        'alchemy-table',
        'alchemist',
        'alchemist',
        '[{"itemTemplateId":"slime-gel","quantity":2},{"itemTemplateId":"ribbon","quantity":1}]',
        'antidote',
        'antidote',
        2,
        'Neutralises common venoms found in the Henesys outskirts.'
      )
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      station = excluded.station,
      required_class = excluded.required_class,
      required_class_id = excluded.required_class_id,
      ingredients_json = excluded.ingredients_json,
      output_item_id = excluded.output_item_id,
      output_item_template_id = excluded.output_item_template_id,
      output_quantity = excluded.output_quantity,
      description = excluded.description
  `));
}

async function seedItems() {
  await db
    .insert(itemTemplates)
    .values([
      {
        id: "bronze-dagger",
        name: "Bronze Dagger",
        description: "A light starter blade built for quick precise strikes.",
        itemType: "weapon",
        damageBase: 4,
        damageStat: "dex",
        acBonus: null,
        effectJson: null,
        value: 45
      },
      {
        id: "iron-sword",
        name: "Iron Sword",
        description: "A reliable one-handed sword favored by new fighters.",
        itemType: "weapon",
        damageBase: 6,
        damageStat: "str",
        acBonus: null,
        effectJson: null,
        value: 80
      },
      {
        id: "wooden-staff",
        name: "Wooden Staff",
        description: "A balanced focus rod for novice spellcasters.",
        itemType: "weapon",
        damageBase: 4,
        damageStat: "int",
        acBonus: null,
        effectJson: null,
        value: 60
      },
      {
        id: "leather-armor",
        name: "Leather Armor",
        description: "Flexible light armor with minimal movement penalty.",
        itemType: "armor",
        damageBase: null,
        damageStat: null,
        acBonus: 1,
        effectJson: null,
        value: 70
      },
      {
        id: "iron-chestplate",
        name: "Iron Chestplate",
        description: "Heavy torso armor designed for frontline combat.",
        itemType: "armor",
        damageBase: null,
        damageStat: null,
        acBonus: 3,
        effectJson: null,
        value: 140
      },
      {
        id: "healing-potion",
        name: "Healing Potion",
        description: "Restores a small amount of HP when consumed.",
        itemType: "consumable",
        damageBase: null,
        damageStat: null,
        acBonus: null,
        effectJson: JSON.stringify({
          effectType: "heal",
          hpRestore: 10
        }),
        value: 35
      },
      {
        id: "antidote",
        name: "Antidote",
        description: "Neutralizes poison status effects.",
        itemType: "consumable",
        damageBase: null,
        damageStat: null,
        acBonus: null,
        effectJson: JSON.stringify({
          effectType: "cleanse",
          removes: ["poison"]
        }),
        value: 30
      },
      {
        id: "mushroom-cap",
        name: "Mushroom Cap",
        description: "A basic material collected from Orange Mushrooms.",
        itemType: "material",
        damageBase: null,
        damageStat: null,
        acBonus: null,
        effectJson: null,
        value: 8
      },
      {
        id: "pig-ear",
        name: "Pig Ear",
        description: "A rough crafting material dropped by pigs.",
        itemType: "material",
        damageBase: null,
        damageStat: null,
        acBonus: null,
        effectJson: null,
        value: 10
      },
      {
        id: "ribbon",
        name: "Ribbon",
        description: "A dyed ribbon scrap harvested from Ribbon Pigs.",
        itemType: "material",
        damageBase: null,
        damageStat: null,
        acBonus: null,
        effectJson: null,
        value: 12
      },
      {
        id: "slime-gel",
        name: "Slime Gel",
        description: "Sticky alchemical material from Green Slimes.",
        itemType: "material",
        damageBase: null,
        damageStat: null,
        acBonus: null,
        effectJson: null,
        value: 11
      }
    ])
    .onConflictDoNothing();
}

async function seedNpcs() {
  await db
    .insert(npcTemplates)
    .values([
      {
        id: "sunggyu",
        name: "Sunggyu",
        description: "A sharp-tongued rogue rival who often gets in your way.",
        personality:
          "Wry, competitive, perpetually in the way. Treats every situation as an opportunity to prove he did it first.",
        scenario:
          "Often appears during risky jobs to prove he can outdo the player.",
        backstory:
          "A guild-raised pickpocket who learned to survive through speed and wit.",
        classId: "rogue",
        isCompanion: true,
        hp: 24,
        ac: 13
      },
      {
        id: "dokyeom",
        name: "Dokyeom",
        description: "A bright and friendly blacksmith mentor with steady patience.",
        personality:
          "Warm, relentlessly cheerful, genuinely skilled. Finds the bright side of everything including imminent danger.",
        scenario:
          "Guides the player through gear upgrades and workshop routines.",
        backstory:
          "A respected forgehand who mentors newcomers from the guild district.",
        classId: "blacksmith",
        isCompanion: true,
        hp: 26,
        ac: 10
      },
      {
        id: "guild-receptionist",
        name: "Guild Receptionist",
        description: "A neutral staffer who handles requests and paperwork.",
        personality: "Composed, efficient, and observant.",
        scenario: "Assigns contracts and tracks completion records.",
        backstory:
          "A long-serving administrator at the Adventurer's Guild front desk.",
        classId: "merchant",
        isCompanion: false,
        hp: 18,
        ac: 10
      }
    ])
    .onConflictDoUpdate({
      target: npcTemplates.id,
      set: {
        name: sql`excluded.name`,
        description: sql`excluded.description`,
        personality: sql`excluded.personality`,
        scenario: sql`excluded.scenario`,
        backstory: sql`excluded.backstory`,
        classId: sql`excluded.class_id`,
        isCompanion: sql`excluded.is_companion`,
        hp: sql`excluded.hp`,
        ac: sql`excluded.ac`
      }
    });
}

async function seedQuests() {
  await db
    .insert(questTemplates)
    .values([
      {
        id: "kill-1-orange-mushroom",
        name: "First Blood",
        description:
          "The guild needs proof you can handle yourself. Slay an Orange Mushroom in the Henesys Outskirts.",
        questType: "kill",
        objectiveJson: JSON.stringify({
          enemyTemplateId: "orange-mushroom",
          required: 1
        }),
        xpReward: 50,
        itemRewardId: null
      },
      {
        id: "kill-10-ribbon-pigs",
        name: "Kill 10 Ribbon Pigs",
        description:
          "Thin the dangerous Ribbon Pig population near the outskirts.",
        questType: "kill",
        objectiveJson: JSON.stringify({
          enemyTemplateId: "ribbon-pig",
          required: 10
        }),
        xpReward: 150,
        itemRewardId: null
      },
      {
        id: "delivery-to-npc",
        name: "Delivery to NPC",
        description: "Deliver a requested package to the guild receptionist.",
        questType: "delivery",
        objectiveJson: JSON.stringify({
          targetNpcId: "guild-receptionist",
          itemId: "mushroom-cap",
          quantity: 3
        }),
        xpReward: 80,
        itemRewardId: null
      },
      {
        id: "escort-merchant-to-henesys-outskirts",
        name: "Escort Merchant to Henesys Outskirts",
        description:
          "Protect a merchant caravan route from Henesys Town to the outskirts.",
        questType: "escort",
        objectiveJson: JSON.stringify({
          escortNpcId: "guild-receptionist",
          destinationLocationId: "henesys-outskirts"
        }),
        xpReward: 120,
        itemRewardId: null
      }
    ])
    .onConflictDoUpdate({
      target: questTemplates.id,
      set: {
        name: sql`excluded.name`,
        description: sql`excluded.description`,
        questType: sql`excluded.quest_type`,
        objectiveJson: sql`excluded.objective_json`,
        xpReward: sql`excluded.xp_reward`,
        itemRewardId: sql`excluded.item_reward_id`
      }
    });
}

async function readCount(tableName: string) {
  const result = await db.run(sql.raw(`SELECT COUNT(*) AS count FROM ${tableName}`));
  return Number(result.rows[0]?.count ?? 0);
}

async function main() {
  await ensureSchemaExtensions();
  await seedClasses();
  await seedSkills();
  await seedItems();
  await seedMonsters();
  await seedLocations();
  await seedRecipes();
  await seedNpcs();
  await seedQuests();

  const counts = {
    class_templates: await readCount("class_templates"),
    skill_templates: await readCount("skill_templates"),
    monster_templates: await readCount("monster_templates"),
    item_templates: await readCount("item_templates"),
    recipe_templates: await readCount("recipe_templates"),
    locations: await readCount("locations"),
    quest_templates: await readCount("quest_templates"),
    npc_templates: await readCount("npc_templates")
  };

  console.table(counts);
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});
