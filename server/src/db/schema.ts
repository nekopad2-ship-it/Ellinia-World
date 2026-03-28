import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";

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

export const nations = sqliteTable(
  "nations",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    faith: text("faith"),
    politicalIdentity: text("political_identity"),
    capitalLocationId: text("capital_location_id"),
    summary: text("summary"),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    slugUnique: uniqueIndex("nations_slug_unique").on(table.slug)
  })
);

export const worldLocations = sqliteTable(
  "world_locations",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    locationType: text("location_type", {
      enum: [
        "continent",
        "landmark",
        "capital_city",
        "capital_settlement",
        "settlement",
        "port_settlement",
        "port_district",
        "field",
        "road_region",
        "region",
        "ancient_region",
        "dynamic_region",
        "rift_zone_region",
        "dungeon_entrance",
        "facility_cluster",
        "special_region"
      ]
    }).notNull(),
    parentLocationId: text("parent_location_id").references(
      (): AnySQLiteColumn => worldLocations.id
    ),
    nationId: text("nation_id").references(() => nations.id),
    safety: text("safety"),
    isSpecialAccess: integer("is_special_access", { mode: "boolean" })
      .notNull()
      .default(false),
    isDiscoverable: integer("is_discoverable", { mode: "boolean" })
      .notNull()
      .default(true),
    isUnlockedByDefault: integer("is_unlocked_by_default", { mode: "boolean" })
      .notNull()
      .default(false),
    summary: text("summary"),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    slugUnique: uniqueIndex("world_locations_slug_unique").on(table.slug),
    parentIdx: index("world_locations_parent_idx").on(table.parentLocationId),
    nationIdx: index("world_locations_nation_idx").on(table.nationId),
    typeIdx: index("world_locations_type_idx").on(table.locationType)
  })
);

export const questTemplates = sqliteTable("quest_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  questType: text("quest_type", {
    enum: [
      "kill",
      "delivery",
      "escort",
      "investigation",
      "dungeon_clear",
      "festival_escort",
      "rift_response",
      "travel",
      "interaction",
      "hybrid"
    ]
  }).notNull(),
  questKind: text("quest_kind", {
    enum: [
      "combat",
      "delivery",
      "escort",
      "investigation",
      "dungeon",
      "festival",
      "rift_response",
      "travel",
      "interaction",
      "hybrid"
    ]
  })
    .notNull()
    .default("combat"),
  isRepeatable: integer("is_repeatable", { mode: "boolean" }).notNull().default(false),
  repeatCooldownHours: integer("repeat_cooldown_hours").notNull().default(0),
  recommendedRank: text("recommended_rank"),
  recommendedPartySize: integer("recommended_party_size"),
  objectiveJson: text("objective_json").notNull(),
  xpReward: integer("xp_reward").notNull(),
  rewardMesos: integer("reward_mesos").notNull().default(0),
  itemRewardId: text("item_reward_id").references(() => itemTemplates.id),
  rewardUnlockLocationId: text("reward_unlock_location_id").references(() => worldLocations.id),
  involvesFollowers: integer("involves_followers", { mode: "boolean" })
    .notNull()
    .default(false),
  templatePayloadJson: text("template_payload_json").notNull().default("{}"),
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

export const locationFacilities = sqliteTable(
  "location_facilities",
  {
    id: text("id").primaryKey(),
    locationId: text("location_id")
      .notNull()
      .references(() => worldLocations.id),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    facilityType: text("facility_type").notNull(),
    operatorNpcTemplateId: text("operator_npc_template_id").references(() => npcTemplates.id),
    isShopCapable: integer("is_shop_capable", { mode: "boolean" })
      .notNull()
      .default(false),
    summary: text("summary"),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    slugUnique: uniqueIndex("location_facilities_slug_unique").on(table.slug),
    locationIdx: index("location_facilities_location_idx").on(table.locationId)
  })
);

export const locationConnections = sqliteTable(
  "location_connections",
  {
    id: text("id").primaryKey(),
    fromLocationId: text("from_location_id")
      .notNull()
      .references(() => worldLocations.id),
    toLocationId: text("to_location_id")
      .notNull()
      .references(() => worldLocations.id),
    routeType: text("route_type").notNull(),
    baseTravelTime: text("base_travel_time"),
    travelDanger: text("travel_danger"),
    travelCostHint: text("travel_cost_hint"),
    accessRule: text("access_rule").notNull().default("open"),
    isBidirectional: integer("is_bidirectional", { mode: "boolean" })
      .notNull()
      .default(true),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    fromIdx: index("location_connections_from_idx").on(table.fromLocationId),
    toIdx: index("location_connections_to_idx").on(table.toLocationId),
    edgeUnique: uniqueIndex("location_connections_edge_unique").on(
      table.fromLocationId,
      table.toLocationId,
      table.routeType
    )
  })
);

export const dungeonTemplates = sqliteTable(
  "dungeon_templates",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    entryLocationId: text("entry_location_id").references(() => worldLocations.id),
    regionLocationId: text("region_location_id").references(() => worldLocations.id),
    dangerTier: text("danger_tier"),
    bossMonsterTemplateId: text("boss_monster_template_id").references(() => monsterTemplates.id),
    isSpecialAccess: integer("is_special_access", { mode: "boolean" })
      .notNull()
      .default(false),
    summary: text("summary"),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    slugUnique: uniqueIndex("dungeon_templates_slug_unique").on(table.slug),
    entryIdx: index("dungeon_templates_entry_idx").on(table.entryLocationId),
    regionIdx: index("dungeon_templates_region_idx").on(table.regionLocationId)
  })
);

export const locationAccessRules = sqliteTable(
  "location_access_rules",
  {
    id: text("id").primaryKey(),
    ruleType: text("rule_type").notNull(),
    targetWorldLocationId: text("target_world_location_id").references(() => worldLocations.id),
    targetLocationConnectionId: text("target_location_connection_id").references(
      () => locationConnections.id
    ),
    targetDungeonTemplateId: text("target_dungeon_template_id").references(
      () => dungeonTemplates.id
    ),
    requiredQuestTemplateId: text("required_quest_template_id").references(() => questTemplates.id),
    requiredRank: text("required_rank"),
    requiredItemTemplateId: text("required_item_template_id").references(() => itemTemplates.id),
    requiredFollowerTemplateId: text("required_follower_template_id"),
    requiredCompanionTemplateId: text("required_companion_template_id"),
    eventKey: text("event_key"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    configJson: text("config_json").notNull().default("{}"),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    targetLocationIdx: index("location_access_rules_target_location_idx").on(
      table.targetWorldLocationId
    ),
    targetConnectionIdx: index("location_access_rules_target_connection_idx").on(
      table.targetLocationConnectionId
    ),
    targetDungeonIdx: index("location_access_rules_target_dungeon_idx").on(
      table.targetDungeonTemplateId
    ),
    exactlyOneTarget: check(
      "location_access_rules_exactly_one_target",
      sql`(
        (CASE WHEN ${table.targetWorldLocationId} IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN ${table.targetLocationConnectionId} IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN ${table.targetDungeonTemplateId} IS NOT NULL THEN 1 ELSE 0 END)
      ) = 1`
    )
  })
);

export const monsterHabitats = sqliteTable(
  "monster_habitats",
  {
    id: text("id").primaryKey(),
    monsterTemplateId: text("monster_template_id")
      .notNull()
      .references(() => monsterTemplates.id),
    worldLocationId: text("world_location_id").references(() => worldLocations.id),
    dungeonTemplateId: text("dungeon_template_id").references(() => dungeonTemplates.id),
    spawnWeight: integer("spawn_weight").notNull().default(1),
    spawnMode: text("spawn_mode").notNull().default("ambient"),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    monsterIdx: index("monster_habitats_monster_idx").on(table.monsterTemplateId),
    locationIdx: index("monster_habitats_location_idx").on(table.worldLocationId),
    dungeonIdx: index("monster_habitats_dungeon_idx").on(table.dungeonTemplateId),
    monsterLocationUnique: uniqueIndex("monster_habitats_monster_location_unique").on(
      table.monsterTemplateId,
      table.worldLocationId,
      table.dungeonTemplateId
    ),
    exactlyOneTarget: check(
      "monster_habitats_exactly_one_target",
      sql`(
        (CASE WHEN ${table.worldLocationId} IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN ${table.dungeonTemplateId} IS NOT NULL THEN 1 ELSE 0 END)
      ) = 1`
    )
  })
);

export const companionTemplates = sqliteTable(
  "companion_templates",
  {
    id: text("id").primaryKey(),
    npcTemplateId: text("npc_template_id")
      .notNull()
      .references(() => npcTemplates.id),
    recruitmentType: text("recruitment_type").notNull().default("permanent"),
    isRecruitable: integer("is_recruitable", { mode: "boolean" })
      .notNull()
      .default(true),
    defaultRelationshipValue: integer("default_relationship_value").notNull().default(0),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    npcUnique: uniqueIndex("companion_templates_npc_unique").on(table.npcTemplateId)
  })
);

export const followerTemplates = sqliteTable(
  "follower_templates",
  {
    id: text("id").primaryKey(),
    npcTemplateId: text("npc_template_id").references(() => npcTemplates.id),
    name: text("name").notNull(),
    followerType: text("follower_type", {
      enum: ["temporary_contract", "story_milestone", "guest_party", "escort"]
    })
      .notNull()
      .default("temporary_contract"),
    recruitmentTrigger: text("recruitment_trigger"),
    defaultDurationTurns: integer("default_duration_turns"),
    isCombatCapable: integer("is_combat_capable", { mode: "boolean" })
      .notNull()
      .default(true),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    npcIdx: index("follower_templates_npc_idx").on(table.npcTemplateId)
  })
);

export const shopNodes = sqliteTable(
  "shop_nodes",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    locationId: text("location_id")
      .notNull()
      .references(() => worldLocations.id),
    facilityId: text("facility_id").references(() => locationFacilities.id),
    shopType: text("shop_type").notNull(),
    serviceModel: text("service_model").notNull().default("mixed"),
    currency: text("currency").notNull().default("mesos"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    slugUnique: uniqueIndex("shop_nodes_slug_unique").on(table.slug),
    locationIdx: index("shop_nodes_location_idx").on(table.locationId),
    facilityIdx: index("shop_nodes_facility_idx").on(table.facilityId)
  })
);

export const shopStockTemplates = sqliteTable(
  "shop_stock_templates",
  {
    id: text("id").primaryKey(),
    shopNodeId: text("shop_node_id")
      .notNull()
      .references(() => shopNodes.id),
    stockType: text("stock_type", {
      enum: ["item", "service"]
    })
      .notNull()
      .default("item"),
    itemTemplateId: text("item_template_id").references(() => itemTemplates.id),
    serviceKey: text("service_key"),
    priceMesos: integer("price_mesos").notNull(),
    stockLimit: integer("stock_limit"),
    restockPolicy: text("restock_policy", {
      enum: ["static", "seasonal", "event", "runtime"]
    })
      .notNull()
      .default("static"),
    isStarterSlice: integer("is_starter_slice", { mode: "boolean" })
      .notNull()
      .default(false),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    shopIdx: index("shop_stock_templates_shop_idx").on(table.shopNodeId),
    itemIdx: index("shop_stock_templates_item_idx").on(table.itemTemplateId)
  })
);

export const festivalTemplates = sqliteTable(
  "festival_templates",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    season: text("season", {
      enum: ["spring", "summer", "autumn", "winter", "all"]
    })
      .notNull()
      .default("all"),
    scope: text("scope").notNull().default("continent"),
    locationId: text("location_id").references(() => worldLocations.id),
    summary: text("summary").notNull(),
    mechanicalHooksJson: text("mechanical_hooks_json").notNull().default("[]"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    slugUnique: uniqueIndex("festival_templates_slug_unique").on(table.slug),
    locationIdx: index("festival_templates_location_idx").on(table.locationId)
  })
);

export const weatherRules = sqliteTable(
  "weather_rules",
  {
    id: text("id").primaryKey(),
    season: text("season", {
      enum: ["spring", "summer", "autumn", "winter", "all"]
    })
      .notNull()
      .default("all"),
    regionLocationId: text("region_location_id").references(() => worldLocations.id),
    rule: text("rule").notNull(),
    mechanicalHooksJson: text("mechanical_hooks_json").notNull().default("[]"),
    severity: text("severity").notNull().default("normal"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    regionIdx: index("weather_rules_region_idx").on(table.regionLocationId)
  })
);

export const economyRules = sqliteTable(
  "economy_rules",
  {
    id: text("id").primaryKey(),
    scopeType: text("scope_type", {
      enum: ["continent", "nation", "location", "shop", "guild", "campaign"]
    }).notNull(),
    nationId: text("nation_id").references(() => nations.id),
    locationId: text("location_id").references(() => worldLocations.id),
    shopNodeId: text("shop_node_id").references(() => shopNodes.id),
    ruleType: text("rule_type").notNull(),
    summary: text("summary").notNull(),
    parametersJson: text("parameters_json").notNull().default("{}"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    nationIdx: index("economy_rules_nation_idx").on(table.nationId),
    locationIdx: index("economy_rules_location_idx").on(table.locationId),
    shopIdx: index("economy_rules_shop_idx").on(table.shopNodeId)
  })
);

export const questObjectiveSteps = sqliteTable(
  "quest_objective_steps",
  {
    id: text("id").primaryKey(),
    questTemplateId: text("quest_template_id")
      .notNull()
      .references(() => questTemplates.id),
    stepIndex: integer("step_index").notNull(),
    stepType: text("step_type", {
      enum: [
        "kill",
        "delivery",
        "escort",
        "investigate",
        "dungeon_clear",
        "travel",
        "talk",
        "collect",
        "use_item",
        "survive",
        "rift_response"
      ]
    }).notNull(),
    targetMonsterTemplateId: text("target_monster_template_id").references(
      () => monsterTemplates.id
    ),
    targetNpcTemplateId: text("target_npc_template_id").references(() => npcTemplates.id),
    targetWorldLocationId: text("target_world_location_id").references(() => worldLocations.id),
    targetDungeonTemplateId: text("target_dungeon_template_id").references(
      () => dungeonTemplates.id
    ),
    targetItemTemplateId: text("target_item_template_id").references(() => itemTemplates.id),
    requiredCount: integer("required_count").notNull().default(1),
    completionMode: text("completion_mode", {
      enum: ["all", "any", "optional"]
    })
      .notNull()
      .default("all"),
    payloadJson: text("payload_json").notNull().default("{}"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    questStepUnique: uniqueIndex("quest_objective_steps_quest_step_unique").on(
      table.questTemplateId,
      table.stepIndex
    ),
    questIdx: index("quest_objective_steps_quest_idx").on(table.questTemplateId)
  })
);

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
  mesos: integer("mesos").notNull().default(0),
  // Deprecated: retained for phase-1 compatibility while runtime/API layers move to mesos.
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

export const questRuns = sqliteTable(
  "quest_runs",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaigns.id),
    questTemplateId: text("quest_template_id")
      .notNull()
      .references(() => questTemplates.id),
    runIndex: integer("run_index").notNull(),
    status: text("status", {
      enum: ["active", "completed", "failed", "abandoned"]
    })
      .notNull()
      .default("active"),
    acceptedAt: text("accepted_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    completedAt: text("completed_at"),
    failedAt: text("failed_at"),
    source: text("source").notNull().default("legacy"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    campaignQuestRunUnique: uniqueIndex("quest_runs_campaign_template_run_unique").on(
      table.campaignId,
      table.questTemplateId,
      table.runIndex
    ),
    campaignStatusIdx: index("quest_runs_campaign_status_idx").on(table.campaignId, table.status)
  })
);

export const campaignQuestStates = sqliteTable(
  "campaign_quest_states",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaigns.id),
    questRunId: text("quest_run_id")
      .notNull()
      .references(() => questRuns.id),
    questTemplateId: text("quest_template_id")
      .notNull()
      .references(() => questTemplates.id),
    status: text("status", {
      enum: ["active", "completed", "failed", "abandoned"]
    })
      .notNull()
      .default("active"),
    currentStepIndex: integer("current_step_index").notNull().default(0),
    progressSummaryJson: text("progress_summary_json").notNull().default("{}"),
    rewardState: text("reward_state", {
      enum: ["none", "pending", "available", "claimed"]
    })
      .notNull()
      .default("pending"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    runUnique: uniqueIndex("campaign_quest_states_run_unique").on(table.questRunId),
    campaignStatusIdx: index("campaign_quest_states_campaign_status_idx").on(
      table.campaignId,
      table.status
    )
  })
);

export const campaignQuestStepStates = sqliteTable(
  "campaign_quest_step_states",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaigns.id),
    questRunId: text("quest_run_id")
      .notNull()
      .references(() => questRuns.id),
    questObjectiveStepId: text("quest_objective_step_id")
      .notNull()
      .references(() => questObjectiveSteps.id),
    status: text("status", {
      enum: ["pending", "active", "completed", "failed", "skipped"]
    })
      .notNull()
      .default("pending"),
    progressCount: integer("progress_count").notNull().default(0),
    progressDataJson: text("progress_data_json").notNull().default("{}"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    runStepUnique: uniqueIndex("campaign_quest_step_states_run_step_unique").on(
      table.questRunId,
      table.questObjectiveStepId
    ),
    campaignIdx: index("campaign_quest_step_states_campaign_idx").on(table.campaignId)
  })
);

export const campaignLocationUnlocks = sqliteTable(
  "campaign_location_unlocks",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaigns.id),
    worldLocationId: text("world_location_id")
      .notNull()
      .references(() => worldLocations.id),
    unlockStatus: text("unlock_status", {
      enum: ["locked", "discovered", "unlocked", "blocked"]
    })
      .notNull()
      .default("locked"),
    discoveredAt: text("discovered_at"),
    unlockedAt: text("unlocked_at"),
    source: text("source"),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    campaignLocationUnique: uniqueIndex("campaign_location_unlocks_campaign_location_unique").on(
      table.campaignId,
      table.worldLocationId
    ),
    campaignStatusIdx: index("campaign_location_unlocks_campaign_status_idx").on(
      table.campaignId,
      table.unlockStatus
    )
  })
);

export const campaignWorldEvents = sqliteTable(
  "campaign_world_events",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaigns.id),
    eventType: text("event_type", {
      enum: [
        "rift_opening",
        "festival_window",
        "dungeon_emergency",
        "access_override",
        "weather_anomaly",
        "story_incident"
      ]
    }).notNull(),
    status: text("status", {
      enum: ["pending", "active", "resolved", "expired", "cancelled"]
    })
      .notNull()
      .default("pending"),
    targetWorldLocationId: text("target_world_location_id").references(() => worldLocations.id),
    targetLocationConnectionId: text("target_location_connection_id").references(
      () => locationConnections.id
    ),
    targetDungeonTemplateId: text("target_dungeon_template_id").references(
      () => dungeonTemplates.id
    ),
    startsAt: text("starts_at"),
    endsAt: text("ends_at"),
    resolvedAt: text("resolved_at"),
    payloadJson: text("payload_json").notNull().default("{}"),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    campaignStatusIdx: index("campaign_world_events_campaign_status_idx").on(
      table.campaignId,
      table.status
    ),
    exactlyOneTarget: check(
      "campaign_world_events_exactly_one_target",
      sql`(
        (CASE WHEN ${table.targetWorldLocationId} IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN ${table.targetLocationConnectionId} IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN ${table.targetDungeonTemplateId} IS NOT NULL THEN 1 ELSE 0 END)
      ) = 1`
    )
  })
);

export const campaignFollowerAssignments = sqliteTable(
  "campaign_follower_assignments",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaigns.id),
    followerTemplateId: text("follower_template_id")
      .notNull()
      .references(() => followerTemplates.id),
    npcTemplateId: text("npc_template_id").references(() => npcTemplates.id),
    assignmentStatus: text("assignment_status", {
      enum: ["offered", "assigned", "active", "completed", "dismissed", "expired"]
    })
      .notNull()
      .default("offered"),
    assignedAt: text("assigned_at"),
    releasedAt: text("released_at"),
    expiresAt: text("expires_at"),
    assignmentSource: text("assignment_source"),
    contractTermsJson: text("contract_terms_json").notNull().default("{}"),
    notes: text("notes"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    campaignStatusIdx: index("campaign_follower_assignments_campaign_status_idx").on(
      table.campaignId,
      table.assignmentStatus
    ),
    campaignFollowerIdx: index("campaign_follower_assignments_campaign_follower_idx").on(
      table.campaignId,
      table.followerTemplateId
    )
  })
);

export const campaignCompanionStates = sqliteTable(
  "campaign_companion_states",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaigns.id),
    companionTemplateId: text("companion_template_id")
      .notNull()
      .references(() => companionTemplates.id),
    npcTemplateId: text("npc_template_id")
      .notNull()
      .references(() => npcTemplates.id),
    stateStatus: text("state_status", {
      enum: ["available", "recruited", "active", "inactive", "downed", "departed"]
    })
      .notNull()
      .default("available"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(false),
    hpCurrent: integer("hp_current").notNull().default(0),
    hpMax: integer("hp_max").notNull().default(0),
    relationshipValue: integer("relationship_value").notNull().default(0),
    portraitPath: text("portrait_path"),
    joinedAt: text("joined_at"),
    leftAt: text("left_at"),
    createdAt: text("created_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: text("updated_at")
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull()
  },
  (table) => ({
    campaignCompanionUnique: uniqueIndex("campaign_companion_states_campaign_companion_unique").on(
      table.campaignId,
      table.companionTemplateId
    ),
    campaignStatusIdx: index("campaign_companion_states_campaign_status_idx").on(
      table.campaignId,
      table.stateStatus
    )
  })
);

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
