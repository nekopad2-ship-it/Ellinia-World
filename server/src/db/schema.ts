import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const classTemplates = sqliteTable("class_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  baseAc: integer("base_ac").notNull(),
  primaryAttackStat: text("primary_attack_stat", {
    enum: ["str", "dex", "int", "wis", "none"]
  }).notNull(),
  attackBonus: integer("attack_bonus").notNull(),
  isSupport: integer("is_support", { mode: "boolean" }).notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const skillTemplates = sqliteTable("skill_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  classId: text("class_id")
    .notNull()
    .references(() => classTemplates.id),
  cooldownRounds: integer("cooldown_rounds").notNull(),
  damageBase: integer("damage_base").notNull(),
  damageStat: text("damage_stat", {
    enum: ["str", "dex", "int", "wis", "none"]
  }).notNull(),
  effectType: text("effect_type", {
    enum: ["damage", "buff", "debuff", "utility", "none"]
  }).notNull(),
  effectDurationRounds: integer("effect_duration_rounds").notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const monsterTemplates = sqliteTable("monster_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  hp: integer("hp").notNull(),
  ac: integer("ac").notNull(),
  attackBonus: integer("attack_bonus").notNull(),
  damageBase: integer("damage_base").notNull(),
  damageStat: text("damage_stat", {
    enum: ["str", "dex", "int", "wis", "none"]
  }).notNull(),
  xpReward: integer("xp_reward").notNull(),
  lootTableJson: text("loot_table_json").notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const itemTemplates = sqliteTable("item_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  itemType: text("item_type", {
    enum: ["weapon", "armor", "consumable", "material", "quest"]
  }).notNull(),
  damageBase: integer("damage_base"),
  damageStat: text("damage_stat", {
    enum: ["str", "dex", "int", "wis", "none"]
  }),
  acBonus: integer("ac_bonus"),
  effectJson: text("effect_json"),
  value: integer("value").notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const recipeTemplates = sqliteTable("recipe_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  station: text("station"),
  requiredClassId: text("required_class_id").references(() => classTemplates.id),
  description: text("description"),
  outputItemTemplateId: text("output_item_template_id").references(() => itemTemplates.id),
  outputItemId: text("output_item_id")
    .notNull()
    .references(() => itemTemplates.id),
  outputQuantity: integer("output_quantity").notNull(),
  ingredientsJson: text("ingredients_json").notNull(),
  requiredClass: text("required_class").references(() => classTemplates.id),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const locations = sqliteTable("locations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  isSafe: integer("is_safe", { mode: "boolean" }).notNull(),
  restEligible: integer("rest_eligible", { mode: "boolean" }).notNull().default(false),
  craftingStations: text("crafting_stations"),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const questTemplates = sqliteTable("quest_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  questType: text("quest_type", {
    enum: ["kill", "delivery", "escort"]
  }).notNull(),
  objectiveJson: text("objective_json").notNull(),
  xpReward: integer("xp_reward").notNull(),
  itemRewardId: text("item_reward_id").references(() => itemTemplates.id),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const npcTemplates = sqliteTable("npc_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  personality: text("personality").notNull(),
  scenario: text("scenario").notNull(),
  backstory: text("backstory").notNull(),
  classId: text("class_id")
    .notNull()
    .references(() => classTemplates.id),
  isCompanion: integer("is_companion", { mode: "boolean" }).notNull(),
  hp: integer("hp").notNull(),
  ac: integer("ac").notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const characterCards = sqliteTable("character_cards", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  libraryLabel: text("library_label"),
  personality: text("personality").notNull(),
  description: text("description").notNull(),
  scenario: text("scenario").notNull(),
  backstory: text("backstory").notNull(),
  firstMessage: text("first_message").notNull().default(""),
  exampleMessages: text("example_messages").notNull().default("[]"),
  classId: text("class_id")
    .notNull()
    .references(() => classTemplates.id),
  portraitPath: text("portrait_path"),
  sourceType: text("source_type", {
    enum: ["seeded", "user-created"]
  }).notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const promptPresets = sqliteTable("prompt_presets", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  systemPrompt: text("system_prompt").notNull(),
  instructionFormat: text("instruction_format").notNull().default(""),
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const personaProfiles = sqliteTable("persona_profiles", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  personality: text("personality").notNull(),
  description: text("description").notNull(),
  scenario: text("scenario").notNull(),
  backstory: text("backstory").notNull(),
  classId: text("class_id")
    .notNull()
    .references(() => classTemplates.id),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const campaigns = sqliteTable("campaigns", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  characterCardId: text("character_card_id").references(() => characterCards.id),
  personaId: text("persona_id").references(() => personaProfiles.id),
  activePresetId: text("active_preset_id").references(() => promptPresets.id),
  starred: integer("starred", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const apiProviders = sqliteTable("api_providers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull(),
  providerType: text("provider_type", {
    enum: ["nanogpt", "openai", "openrouter", "custom"]
  }).notNull(),
  apiKeyEnvVar: text("api_key_env_var").notNull(),
  modelsEndpoint: text("models_endpoint").notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const playerState = sqliteTable("player_state", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id")
    .notNull()
    .references(() => campaigns.id)
    .unique(),
  name: text("name").notNull(),
  classId: text("class_id")
    .notNull()
    .references(() => classTemplates.id),
  personality: text("personality").notNull(),
  description: text("description").notNull(),
  scenario: text("scenario").notNull(),
  backstory: text("backstory").notNull(),
  portraitPath: text("portrait_path"),
  hpCurrent: integer("hp_current").notNull(),
  hpMax: integer("hp_max").notNull(),
  level: integer("level").notNull(),
  xpCurrent: integer("xp_current").notNull(),
  xpToNextLevel: integer("xp_to_next_level").notNull(),
  strength: integer("strength").notNull(),
  dexterity: integer("dexterity").notNull(),
  constitution: integer("constitution").notNull(),
  intelligence: integer("intelligence").notNull(),
  wisdom: integer("wisdom").notNull(),
  charisma: integer("charisma").notNull(),
  currentLocationId: text("current_location_id")
    .notNull()
    .references(() => locations.id),
  gold: integer("gold").notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const inventoryItems = sqliteTable("inventory_items", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id")
    .notNull()
    .references(() => campaigns.id),
  itemTemplateId: text("item_template_id")
    .notNull()
    .references(() => itemTemplates.id),
  quantity: integer("quantity").notNull(),
  isEquipped: integer("is_equipped", { mode: "boolean" }).notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const unlockedSkills = sqliteTable("unlocked_skills", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id")
    .notNull()
    .references(() => campaigns.id),
  skillTemplateId: text("skill_template_id")
    .notNull()
    .references(() => skillTemplates.id),
  cooldownRemaining: integer("cooldown_remaining").notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const questProgress = sqliteTable("quest_progress", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id")
    .notNull()
    .references(() => campaigns.id),
  questTemplateId: text("quest_template_id")
    .notNull()
    .references(() => questTemplates.id),
  status: text("status", {
    enum: ["active", "completed", "failed"]
  }).notNull(),
  progressJson: text("progress_json").notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const companionState = sqliteTable("companion_state", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id")
    .notNull()
    .references(() => campaigns.id),
  npcTemplateId: text("npc_template_id")
    .notNull()
    .references(() => npcTemplates.id),
  isActive: integer("is_active", { mode: "boolean" }).notNull(),
  hpCurrent: integer("hp_current").notNull(),
  hpMax: integer("hp_max").notNull(),
  portraitPath: text("portrait_path"),
  relationshipValue: integer("relationship_value").notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const turnHistory = sqliteTable("turn_history", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id")
    .notNull()
    .references(() => campaigns.id),
  turnNumber: integer("turn_number").notNull(),
  playerInput: text("player_input").notNull(),
  narration: text("narration").notNull(),
  resolvedResultJson: text("resolved_result_json").notNull(),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const sceneState = sqliteTable("scene_state", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id")
    .notNull()
    .references(() => campaigns.id)
    .unique(),
  locationId: text("location_id")
    .notNull()
    .references(() => locations.id),
  activeEnemiesJson: text("active_enemies_json").notNull(),
  sceneDescription: text("scene_description").notNull(),
  inCombat: integer("in_combat", { mode: "boolean" }).notNull(),
  phase: text("phase", {
    enum: ["exploration", "combat", "town", "dialogue", "rest"]
  })
    .notNull()
    .default("town"),
  availableActionsJson: text("available_actions_json").notNull().default("[]"),
  talkActionLabel: text("talk_action_label").notNull().default("Talk"),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const campaignActiveCharacter = sqliteTable("campaign_active_character", {
  campaignId: text("campaign_id")
    .primaryKey()
    .references(() => campaigns.id),
  characterCardId: text("character_card_id")
    .notNull()
    .references(() => characterCards.id),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const campaignMemorySummary = sqliteTable("campaign_memory_summary", {
  campaignId: text("campaign_id")
    .primaryKey()
    .references(() => campaigns.id),
  summaryText: text("summary_text").notNull(),
  basedOnTurnNumber: integer("based_on_turn_number").notNull().default(0),
  updatedAt: text("updated_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});

export const chatMessages = sqliteTable("chat_messages", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id")
    .notNull()
    .references(() => campaigns.id),
  turnNumber: integer("turn_number"),
  role: text("role", {
    enum: ["user", "char", "narrator", "great-sage", "system"]
  }).notNull(),
  speakerId: text("speaker_id"),
  content: text("content").notNull(),
  metadataJson: text("metadata_json"),
  createdAt: text("created_at")
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull()
});
