import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { db } from "./client.js";
import { ensureSchemaExtensions } from "./ensureSchemaExtensions.js";
import {
  classTemplates,
  companionTemplates,
  dungeonTemplates,
  followerTemplates,
  itemTemplates,
  locationConnections,
  locationAccessRules,
  locationFacilities,
  monsterHabitats,
  monsterTemplates,
  nations,
  npcTemplates,
  questObjectiveSteps,
  questTemplates,
  shopNodes,
  shopStockTemplates,
  skillTemplates,
  worldLocations
} from "./schema.js";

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
      },
      {
        id: "blue-snail",
        name: "Blue Snail",
        description: "A coastal crawler common around Nautilus breakwaters.",
        hp: 14,
        ac: 10,
        attackBonus: 1,
        damageBase: 2,
        damageStat: "str",
        xpReward: 18,
        lootTableJson: JSON.stringify([{ itemId: "snail-shell", chance: 0.8, min: 1, max: 2 }])
      },
      {
        id: "dark-stump",
        name: "Dark Stump",
        description: "A hardened animated stump found near rocky Perion ridges.",
        hp: 34,
        ac: 12,
        attackBonus: 2,
        damageBase: 5,
        damageStat: "str",
        xpReward: 52,
        lootTableJson: JSON.stringify([{ itemId: "stump-bark", chance: 0.75, min: 1, max: 2 }])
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
    INSERT INTO locations (id, name, description, is_safe, rest_eligible, crafting_stations)
    VALUES
      ('loc-henesys-market', 'Henesys Market', 'Trade capital district and the Henesys starter hub.', 1, 1, '["forge","alchemy-table"]'),
      ('loc-henesys-forest-margin', 'Henesys Forest Margin', 'Low-rank hunting edge near farmlands and tree line.', 0, 0, '[]'),
      ('loc-henesys-eastern-fields', 'Henesys Eastern Fields', 'Open training fields with beginner monster activity.', 0, 0, '[]'),
      ('loc-ant-tunnel', 'Ant Tunnel', 'Early qualifying dungeon access route under Henesys territory.', 0, 0, '[]'),
      ('loc-nautilus-harbor', 'Nautilus Harbor', 'A busy cross-regional harbor linking sea and inland trade routes.', 1, 1, '[]'),
      ('loc-nautilus-docks', 'Nautilus Docks', 'Dock district with ferry crews, quartermasters, and loading yards.', 1, 0, '[]'),
      ('loc-nautilus-breakwater', 'Nautilus Breakwater', 'Outer seawall patrol strip where low-tier coastal monsters gather.', 0, 0, '[]'),
      ('loc-perion-outpost', 'Perion Outpost', 'A frontier settlement guarding the approach into Perion lands.', 1, 1, '["forge"]'),
      ('loc-perion-ridge', 'Perion Ridge', 'Rocky training ridge with harsher monster pressure than Henesys fields.', 0, 0, '[]'),
      ('henesys-town', 'Henesys Town (Legacy)', 'Legacy compatibility alias for pre-canonical runtime paths.', 1, 1, '["forge","alchemy-table"]'),
      ('henesys-outskirts', 'Henesys Outskirts (Legacy)', 'Legacy compatibility outskirts node.', 0, 0, '[]'),
      ('adventurers-guild', 'Adventurer''s Guild (Legacy)', 'Legacy compatibility quest board node.', 1, 0, '[]')
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      is_safe = excluded.is_safe,
      rest_eligible = excluded.rest_eligible,
      crafting_stations = excluded.crafting_stations
  `));
}

async function seedCanonicalWorld() {
  await db
    .insert(nations)
    .values([
      {
        id: "nation-henesys",
        slug: "henesys",
        name: "Henesys",
        faith: "Secular neutrality",
        politicalIdentity: "trade_city_nation",
        capitalLocationId: null,
        summary: "Trade-first city nation and home of the Adventurer's Guild hub."
      },
      {
        id: "nation-nautilus",
        slug: "nautilus",
        name: "Nautilus Freeport",
        faith: "Mariner pragmatism",
        politicalIdentity: "port_free_city",
        capitalLocationId: null,
        summary: "Maritime harbor city controlling coastal transit lanes."
      },
      {
        id: "nation-perion",
        slug: "perion",
        name: "Perion Frontier",
        faith: "Frontier stoicism",
        politicalIdentity: "frontier_militia",
        capitalLocationId: null,
        summary: "Stone-walled frontier territory focused on defense and patrol routes."
      }
    ])
    .onConflictDoUpdate({
      target: nations.id,
      set: {
        slug: sql`excluded.slug`,
        name: sql`excluded.name`,
        faith: sql`excluded.faith`,
        politicalIdentity: sql`excluded.political_identity`,
        summary: sql`excluded.summary`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });

  await db
    .insert(worldLocations)
    .values([
      {
        id: "loc-henesys-market",
        slug: "henesys-market",
        name: "Henesys Market",
        locationType: "capital_city",
        parentLocationId: null,
        nationId: "nation-henesys",
        safety: "safe",
        isSpecialAccess: false,
        isDiscoverable: true,
        isUnlockedByDefault: true,
        summary: "Henesys capital district and adventurer hub."
      },
      {
        id: "loc-henesys-forest-margin",
        slug: "henesys-forest-margin",
        name: "Henesys Forest Margin",
        locationType: "field",
        parentLocationId: "loc-henesys-market",
        nationId: "nation-henesys",
        safety: "low_risk",
        isSpecialAccess: false,
        isDiscoverable: true,
        isUnlockedByDefault: true,
        summary: "Starter hunting stretch at the forest edge."
      },
      {
        id: "loc-henesys-eastern-fields",
        slug: "henesys-eastern-fields",
        name: "Henesys Eastern Fields",
        locationType: "field",
        parentLocationId: "loc-henesys-market",
        nationId: "nation-henesys",
        safety: "low_risk",
        isSpecialAccess: false,
        isDiscoverable: true,
        isUnlockedByDefault: true,
        summary: "Open field routes where early hunts and escorts occur."
      },
      {
        id: "loc-ant-tunnel",
        slug: "ant-tunnel",
        name: "Ant Tunnel",
        locationType: "dungeon_entrance",
        parentLocationId: "loc-henesys-market",
        nationId: "nation-henesys",
        safety: "dangerous",
        isSpecialAccess: false,
        isDiscoverable: true,
        isUnlockedByDefault: false,
        summary: "Early qualifying dungeon route below Henesys territory."
      },
      {
        id: "loc-nautilus-harbor",
        slug: "nautilus-harbor",
        name: "Nautilus Harbor",
        locationType: "port_settlement",
        parentLocationId: null,
        nationId: "nation-nautilus",
        safety: "safe",
        isSpecialAccess: false,
        isDiscoverable: true,
        isUnlockedByDefault: true,
        summary: "Major coastal harbor linking Henesys routes to western sea lanes."
      },
      {
        id: "loc-nautilus-docks",
        slug: "nautilus-docks",
        name: "Nautilus Docks",
        locationType: "port_district",
        parentLocationId: "loc-nautilus-harbor",
        nationId: "nation-nautilus",
        safety: "safe",
        isSpecialAccess: false,
        isDiscoverable: true,
        isUnlockedByDefault: true,
        summary: "Dockworker district and staging area for harbor contracts."
      },
      {
        id: "loc-nautilus-breakwater",
        slug: "nautilus-breakwater",
        name: "Nautilus Breakwater",
        locationType: "field",
        parentLocationId: "loc-nautilus-harbor",
        nationId: "nation-nautilus",
        safety: "low_risk",
        isSpecialAccess: false,
        isDiscoverable: true,
        isUnlockedByDefault: true,
        summary: "Outer seawall patrol line where beginner coastal hunts take place."
      },
      {
        id: "loc-perion-outpost",
        slug: "perion-outpost",
        name: "Perion Outpost",
        locationType: "settlement",
        parentLocationId: null,
        nationId: "nation-perion",
        safety: "contested",
        isSpecialAccess: false,
        isDiscoverable: true,
        isUnlockedByDefault: false,
        summary: "Frontier gate settlement for Perion patrol routes."
      },
      {
        id: "loc-perion-ridge",
        slug: "perion-ridge",
        name: "Perion Ridge",
        locationType: "field",
        parentLocationId: "loc-perion-outpost",
        nationId: "nation-perion",
        safety: "dangerous",
        isSpecialAccess: false,
        isDiscoverable: true,
        isUnlockedByDefault: false,
        summary: "Rocky ridge patrol zone where stronger field monsters roam."
      }
    ])
    .onConflictDoUpdate({
      target: worldLocations.id,
      set: {
        slug: sql`excluded.slug`,
        name: sql`excluded.name`,
        locationType: sql`excluded.location_type`,
        parentLocationId: sql`excluded.parent_location_id`,
        nationId: sql`excluded.nation_id`,
        safety: sql`excluded.safety`,
        isSpecialAccess: sql`excluded.is_special_access`,
        isDiscoverable: sql`excluded.is_discoverable`,
        isUnlockedByDefault: sql`excluded.is_unlocked_by_default`,
        summary: sql`excluded.summary`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });

  await db
    .update(nations)
    .set({
      capitalLocationId: "loc-henesys-market",
      updatedAt: sql`CURRENT_TIMESTAMP`
    })
    .where(eq(nations.id, "nation-henesys"));
  await db
    .update(nations)
    .set({
      capitalLocationId: "loc-nautilus-harbor",
      updatedAt: sql`CURRENT_TIMESTAMP`
    })
    .where(eq(nations.id, "nation-nautilus"));
  await db
    .update(nations)
    .set({
      capitalLocationId: "loc-perion-outpost",
      updatedAt: sql`CURRENT_TIMESTAMP`
    })
    .where(eq(nations.id, "nation-perion"));
}

async function seedCanonicalLocationsAndShops() {
  await db
    .insert(locationFacilities)
    .values([
      {
        id: "fac-grand-hall",
        locationId: "loc-henesys-market",
        slug: "grand-hall",
        name: "The Grand Hall",
        facilityType: "guild_hall",
        operatorNpcTemplateId: "guild-receptionist",
        isShopCapable: false,
        summary: "Adventurer's Guild HQ and quest board center."
      },
      {
        id: "fac-farrow-inn",
        locationId: "loc-henesys-market",
        slug: "farrow-inn",
        name: "The Farrow Inn",
        facilityType: "inn",
        operatorNpcTemplateId: null,
        isShopCapable: true,
        summary: "Primary lodging and rumor hub in Henesys."
      },
      {
        id: "fac-dokyeoms-forge",
        locationId: "loc-henesys-market",
        slug: "dokyeoms-forge",
        name: "Dokyeom's Forge",
        facilityType: "forge_workshop",
        operatorNpcTemplateId: "dokyeom",
        isShopCapable: true,
        summary: "Commission forge and repair workshop."
      },
      {
        id: "fac-henesys-apothecary",
        locationId: "loc-henesys-market",
        slug: "henesys-apothecary",
        name: "Henesys Capital Apothecary",
        facilityType: "apothecary",
        operatorNpcTemplateId: null,
        isShopCapable: true,
        summary: "Capital potion and medicine supplier."
      },
      {
        id: "fac-nautilus-command",
        locationId: "loc-nautilus-harbor",
        slug: "nautilus-command",
        name: "Nautilus Command Office",
        facilityType: "harbor_command",
        operatorNpcTemplateId: null,
        isShopCapable: false,
        summary: "Harbor routing office for charter and patrol approvals."
      },
      {
        id: "fac-nautilus-clinic",
        locationId: "loc-nautilus-harbor",
        slug: "nautilus-clinic",
        name: "Nautilus Seaside Clinic",
        facilityType: "apothecary",
        operatorNpcTemplateId: null,
        isShopCapable: true,
        summary: "Coastal clinic supplying field medicine and antidotes."
      },
      {
        id: "fac-perion-hall",
        locationId: "loc-perion-outpost",
        slug: "perion-hall",
        name: "Perion Watch Hall",
        facilityType: "guild_hall",
        operatorNpcTemplateId: null,
        isShopCapable: false,
        summary: "Perion outpost command hall for patrol and frontier dispatch."
      },
      {
        id: "fac-perion-stoneforge",
        locationId: "loc-perion-outpost",
        slug: "perion-stoneforge",
        name: "Perion Stoneforge",
        facilityType: "forge_workshop",
        operatorNpcTemplateId: null,
        isShopCapable: true,
        summary: "Stone-and-iron workshop supporting Perion patrol gear."
      }
    ])
    .onConflictDoUpdate({
      target: locationFacilities.id,
      set: {
        locationId: sql`excluded.location_id`,
        slug: sql`excluded.slug`,
        name: sql`excluded.name`,
        facilityType: sql`excluded.facility_type`,
        operatorNpcTemplateId: sql`excluded.operator_npc_template_id`,
        isShopCapable: sql`excluded.is_shop_capable`,
        summary: sql`excluded.summary`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });

  await db
    .insert(locationConnections)
    .values([
      {
        id: "route-henesys-market-forest-margin",
        fromLocationId: "loc-henesys-market",
        toLocationId: "loc-henesys-forest-margin",
        routeType: "road",
        baseTravelTime: "short",
        travelDanger: "low",
        accessRule: "open",
        isBidirectional: true
      },
      {
        id: "route-henesys-market-eastern-fields",
        fromLocationId: "loc-henesys-market",
        toLocationId: "loc-henesys-eastern-fields",
        routeType: "road",
        baseTravelTime: "short",
        travelDanger: "low",
        accessRule: "open",
        isBidirectional: true
      },
      {
        id: "route-forest-margin-ant-tunnel",
        fromLocationId: "loc-henesys-forest-margin",
        toLocationId: "loc-ant-tunnel",
        routeType: "trail",
        baseTravelTime: "short",
        travelDanger: "medium",
        accessRule: "guild-clearance",
        isBidirectional: true
      },
      {
        id: "route-henesys-market-nautilus-harbor",
        fromLocationId: "loc-henesys-market",
        toLocationId: "loc-nautilus-harbor",
        routeType: "road",
        baseTravelTime: "medium",
        travelDanger: "low",
        accessRule: "open",
        isBidirectional: true
      },
      {
        id: "route-nautilus-harbor-nautilus-breakwater",
        fromLocationId: "loc-nautilus-harbor",
        toLocationId: "loc-nautilus-breakwater",
        routeType: "road",
        baseTravelTime: "short",
        travelDanger: "low",
        accessRule: "open",
        isBidirectional: true
      },
      {
        id: "route-nautilus-harbor-perion-outpost",
        fromLocationId: "loc-nautilus-harbor",
        toLocationId: "loc-perion-outpost",
        routeType: "road",
        baseTravelTime: "medium",
        travelDanger: "medium",
        accessRule: "charter-clearance",
        isBidirectional: true
      },
      {
        id: "route-perion-outpost-perion-ridge",
        fromLocationId: "loc-perion-outpost",
        toLocationId: "loc-perion-ridge",
        routeType: "trail",
        baseTravelTime: "short",
        travelDanger: "high",
        accessRule: "frontier-patrol",
        isBidirectional: true
      }
    ])
    .onConflictDoNothing();

  await db
    .insert(shopNodes)
    .values([
      {
        id: "shop-farrow-inn",
        slug: "shop-farrow-inn",
        name: "The Farrow Inn",
        locationId: "loc-henesys-market",
        facilityId: "fac-farrow-inn",
        shopType: "inn_tavern",
        serviceModel: "services",
        currency: "mesos",
        isActive: true
      },
      {
        id: "shop-dokyeoms-forge",
        slug: "shop-dokyeoms-forge",
        name: "Dokyeom's Forge",
        locationId: "loc-henesys-market",
        facilityId: "fac-dokyeoms-forge",
        shopType: "blacksmith",
        serviceModel: "mixed",
        currency: "mesos",
        isActive: true
      },
      {
        id: "shop-henesys-apothecary",
        slug: "shop-henesys-apothecary",
        name: "Henesys Capital Apothecary",
        locationId: "loc-henesys-market",
        facilityId: "fac-henesys-apothecary",
        shopType: "apothecary",
        serviceModel: "mixed",
        currency: "mesos",
        isActive: true
      },
      {
        id: "shop-nautilus-clinic",
        slug: "shop-nautilus-clinic",
        name: "Nautilus Seaside Clinic",
        locationId: "loc-nautilus-harbor",
        facilityId: "fac-nautilus-clinic",
        shopType: "apothecary",
        serviceModel: "mixed",
        currency: "mesos",
        isActive: true
      },
      {
        id: "shop-perion-stoneforge",
        slug: "shop-perion-stoneforge",
        name: "Perion Stoneforge",
        locationId: "loc-perion-outpost",
        facilityId: "fac-perion-stoneforge",
        shopType: "blacksmith",
        serviceModel: "mixed",
        currency: "mesos",
        isActive: true
      }
    ])
    .onConflictDoUpdate({
      target: shopNodes.id,
      set: {
        slug: sql`excluded.slug`,
        name: sql`excluded.name`,
        locationId: sql`excluded.location_id`,
        facilityId: sql`excluded.facility_id`,
        shopType: sql`excluded.shop_type`,
        serviceModel: sql`excluded.service_model`,
        currency: sql`excluded.currency`,
        isActive: sql`excluded.is_active`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });

  await db
    .insert(shopStockTemplates)
    .values([
      {
        id: "stock-apothecary-healing-potion",
        shopNodeId: "shop-henesys-apothecary",
        stockType: "item",
        itemTemplateId: "healing-potion",
        serviceKey: null,
        priceMesos: 35,
        stockLimit: null,
        restockPolicy: "static",
        isStarterSlice: true
      },
      {
        id: "stock-apothecary-antidote",
        shopNodeId: "shop-henesys-apothecary",
        stockType: "item",
        itemTemplateId: "antidote",
        serviceKey: null,
        priceMesos: 30,
        stockLimit: null,
        restockPolicy: "static",
        isStarterSlice: true
      },
      {
        id: "stock-forge-bronze-dagger",
        shopNodeId: "shop-dokyeoms-forge",
        stockType: "item",
        itemTemplateId: "bronze-dagger",
        serviceKey: null,
        priceMesos: 45,
        stockLimit: null,
        restockPolicy: "static",
        isStarterSlice: true
      },
      {
        id: "stock-forge-leather-armor",
        shopNodeId: "shop-dokyeoms-forge",
        stockType: "item",
        itemTemplateId: "leather-armor",
        serviceKey: null,
        priceMesos: 70,
        stockLimit: null,
        restockPolicy: "static",
        isStarterSlice: true
      },
      {
        id: "stock-nautilus-clinic-healing-potion",
        shopNodeId: "shop-nautilus-clinic",
        stockType: "item",
        itemTemplateId: "healing-potion",
        serviceKey: null,
        priceMesos: 36,
        stockLimit: null,
        restockPolicy: "static",
        isStarterSlice: false
      },
      {
        id: "stock-nautilus-clinic-antidote",
        shopNodeId: "shop-nautilus-clinic",
        stockType: "item",
        itemTemplateId: "antidote",
        serviceKey: null,
        priceMesos: 32,
        stockLimit: null,
        restockPolicy: "static",
        isStarterSlice: false
      },
      {
        id: "stock-perion-stoneforge-iron-sword",
        shopNodeId: "shop-perion-stoneforge",
        stockType: "item",
        itemTemplateId: "iron-sword",
        serviceKey: null,
        priceMesos: 85,
        stockLimit: null,
        restockPolicy: "static",
        isStarterSlice: false
      },
      {
        id: "stock-perion-stoneforge-iron-chestplate",
        shopNodeId: "shop-perion-stoneforge",
        stockType: "item",
        itemTemplateId: "iron-chestplate",
        serviceKey: null,
        priceMesos: 150,
        stockLimit: null,
        restockPolicy: "static",
        isStarterSlice: false
      }
    ])
    .onConflictDoUpdate({
      target: shopStockTemplates.id,
      set: {
        shopNodeId: sql`excluded.shop_node_id`,
        stockType: sql`excluded.stock_type`,
        itemTemplateId: sql`excluded.item_template_id`,
        serviceKey: sql`excluded.service_key`,
        priceMesos: sql`excluded.price_mesos`,
        stockLimit: sql`excluded.stock_limit`,
        restockPolicy: sql`excluded.restock_policy`,
        isStarterSlice: sql`excluded.is_starter_slice`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });

}

async function seedCanonicalDungeonsAndHabitats() {
  await db
    .insert(dungeonTemplates)
    .values([
      {
        id: "dungeon-ant-tunnel",
        slug: "ant-tunnel",
        name: "Ant Tunnel",
        entryLocationId: "loc-ant-tunnel",
        regionLocationId: "loc-ant-tunnel",
        dangerTier: "f_rank",
        bossMonsterTemplateId: null,
        isSpecialAccess: false,
        summary: "Starter qualifying dungeon for low-rank parties."
      }
    ])
    .onConflictDoUpdate({
      target: dungeonTemplates.id,
      set: {
        slug: sql`excluded.slug`,
        name: sql`excluded.name`,
        entryLocationId: sql`excluded.entry_location_id`,
        regionLocationId: sql`excluded.region_location_id`,
        dangerTier: sql`excluded.danger_tier`,
        bossMonsterTemplateId: sql`excluded.boss_monster_template_id`,
        isSpecialAccess: sql`excluded.is_special_access`,
        summary: sql`excluded.summary`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });

  await db
    .insert(monsterHabitats)
    .values([
      {
        id: "hab-orange-mushroom-forest-margin",
        monsterTemplateId: "orange-mushroom",
        worldLocationId: "loc-henesys-forest-margin",
        dungeonTemplateId: null,
        spawnWeight: 4,
        spawnMode: "ambient"
      },
      {
        id: "hab-pig-eastern-fields",
        monsterTemplateId: "pig",
        worldLocationId: "loc-henesys-eastern-fields",
        dungeonTemplateId: null,
        spawnWeight: 3,
        spawnMode: "ambient"
      },
      {
        id: "hab-ribbon-pig-eastern-fields",
        monsterTemplateId: "ribbon-pig",
        worldLocationId: "loc-henesys-eastern-fields",
        dungeonTemplateId: null,
        spawnWeight: 2,
        spawnMode: "ambient"
      },
      {
        id: "hab-green-slime-ant-tunnel",
        monsterTemplateId: "green-slime",
        worldLocationId: null,
        dungeonTemplateId: "dungeon-ant-tunnel",
        spawnWeight: 3,
        spawnMode: "dungeon"
      },
      {
        id: "hab-blue-snail-nautilus-breakwater",
        monsterTemplateId: "blue-snail",
        worldLocationId: "loc-nautilus-breakwater",
        dungeonTemplateId: null,
        spawnWeight: 4,
        spawnMode: "ambient"
      },
      {
        id: "hab-dark-stump-perion-ridge",
        monsterTemplateId: "dark-stump",
        worldLocationId: "loc-perion-ridge",
        dungeonTemplateId: null,
        spawnWeight: 3,
        spawnMode: "ambient"
      }
    ])
    .onConflictDoUpdate({
      target: monsterHabitats.id,
      set: {
        monsterTemplateId: sql`excluded.monster_template_id`,
        worldLocationId: sql`excluded.world_location_id`,
        dungeonTemplateId: sql`excluded.dungeon_template_id`,
        spawnWeight: sql`excluded.spawn_weight`,
        spawnMode: sql`excluded.spawn_mode`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });
}

async function seedCanonicalCompanionAndFollowerTemplates() {
  await db
    .insert(companionTemplates)
    .values([
      {
        id: "companion-dokyeom",
        npcTemplateId: "dokyeom",
        recruitmentType: "permanent",
        isRecruitable: true,
        defaultRelationshipValue: 0,
        notes: "Henesys forge mentor recruitable over campaign progression."
      },
      {
        id: "companion-sunggyu",
        npcTemplateId: "sunggyu",
        recruitmentType: "permanent",
        isRecruitable: true,
        defaultRelationshipValue: 0,
        notes: "Guild rival companion candidate."
      }
    ])
    .onConflictDoUpdate({
      target: companionTemplates.id,
      set: {
        npcTemplateId: sql`excluded.npc_template_id`,
        recruitmentType: sql`excluded.recruitment_type`,
        isRecruitable: sql`excluded.is_recruitable`,
        defaultRelationshipValue: sql`excluded.default_relationship_value`,
        notes: sql`excluded.notes`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });

  await db
    .insert(followerTemplates)
    .values([
      {
        id: "follower-wren",
        npcTemplateId: null,
        name: "Wren",
        followerType: "escort",
        recruitmentTrigger: "quest-pilgrim-road-anomaly",
        defaultDurationTurns: 8,
        isCombatCapable: true,
        notes: "Temporary escort/pathfinding ally."
      },
      {
        id: "follower-cael",
        npcTemplateId: null,
        name: "Cael",
        followerType: "temporary_contract",
        recruitmentTrigger: "quest-cael-boundary-pass",
        defaultDurationTurns: 10,
        isCombatCapable: true,
        notes: "Boundary guide contract follower."
      }
    ])
    .onConflictDoUpdate({
      target: followerTemplates.id,
      set: {
        npcTemplateId: sql`excluded.npc_template_id`,
        name: sql`excluded.name`,
        followerType: sql`excluded.follower_type`,
        recruitmentTrigger: sql`excluded.recruitment_trigger`,
        defaultDurationTurns: sql`excluded.default_duration_turns`,
        isCombatCapable: sql`excluded.is_combat_capable`,
        notes: sql`excluded.notes`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });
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
      },
      {
        id: "snail-shell",
        name: "Snail Shell",
        description: "A polished shell used for basic alchemy and trade contracts.",
        itemType: "material",
        damageBase: null,
        damageStat: null,
        acBonus: null,
        effectJson: null,
        value: 9
      },
      {
        id: "stump-bark",
        name: "Stump Bark",
        description: "Dense bark strips from animated stumps near Perion.",
        itemType: "material",
        damageBase: null,
        damageStat: null,
        acBonus: null,
        effectJson: null,
        value: 14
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
        id: "quest-field-boar-cull",
        name: "Field Boar Cull",
        description:
          "Thin dangerous field monsters at the Henesys margin and return with proof.",
        questType: "kill",
        questKind: "combat",
        isRepeatable: true,
        repeatCooldownHours: 0,
        recommendedRank: "F",
        recommendedPartySize: 1,
        objectiveJson: JSON.stringify({
          enemyTemplateId: "pig",
          required: 3
        }),
        xpReward: 60,
        rewardMesos: 45,
        itemRewardId: null,
        rewardUnlockLocationId: null,
        involvesFollowers: false,
        templatePayloadJson: "{}"
      },
      {
        id: "quest-ant-tunnel-qualification",
        name: "Ant Tunnel Qualification",
        description:
          "Clear a qualifying Ant Tunnel sweep and report back to Grand Hall.",
        questType: "kill",
        questKind: "dungeon",
        isRepeatable: false,
        repeatCooldownHours: 0,
        recommendedRank: "F",
        recommendedPartySize: 1,
        objectiveJson: JSON.stringify({
          enemyTemplateId: "orange-mushroom",
          required: 2,
          destinationLocationId: "loc-henesys-forest-margin"
        }),
        xpReward: 120,
        rewardMesos: 90,
        itemRewardId: null,
        rewardUnlockLocationId: "loc-ant-tunnel",
        involvesFollowers: false,
        templatePayloadJson: "{}"
      },
      {
        id: "quest-open-road-security",
        name: "Open Road Security",
        description: "Escort a short-route supply convoy out of Henesys Market and back.",
        questType: "escort",
        questKind: "escort",
        isRepeatable: true,
        repeatCooldownHours: 6,
        recommendedRank: "F",
        recommendedPartySize: 1,
        objectiveJson: JSON.stringify({
          escortNpcId: "guild-receptionist",
          destinationLocationId: "loc-henesys-forest-margin"
        }),
        xpReward: 80,
        rewardMesos: 55,
        itemRewardId: null,
        rewardUnlockLocationId: null,
        involvesFollowers: true,
        templatePayloadJson: "{}"
      },
      {
        id: "delivery-to-npc",
        name: "Delivery to Grand Hall",
        description: "Deliver a requested package to the guild receptionist.",
        questType: "delivery",
        questKind: "delivery",
        isRepeatable: true,
        repeatCooldownHours: 0,
        recommendedRank: "F",
        recommendedPartySize: 1,
        objectiveJson: JSON.stringify({
          targetNpcId: "guild-receptionist",
          itemId: "mushroom-cap",
          quantity: 3
        }),
        xpReward: 80,
        rewardMesos: 40,
        itemRewardId: null,
        rewardUnlockLocationId: null,
        involvesFollowers: false,
        templatePayloadJson: "{}"
      },
      {
        id: "quest-nautilus-breakwater-cull",
        name: "Breakwater Cull",
        description:
          "Reduce Blue Snail pressure at Nautilus Breakwater before dock traffic resumes.",
        questType: "kill",
        questKind: "combat",
        isRepeatable: true,
        repeatCooldownHours: 2,
        recommendedRank: "F",
        recommendedPartySize: 1,
        objectiveJson: JSON.stringify({
          enemyTemplateId: "blue-snail",
          required: 4
        }),
        xpReward: 75,
        rewardMesos: 58,
        itemRewardId: null,
        rewardUnlockLocationId: null,
        involvesFollowers: false,
        templatePayloadJson: "{}"
      },
      {
        id: "quest-nautilus-route-charter",
        name: "Nautilus Route Charter",
        description:
          "Secure trade-route clearance from Nautilus Command to open travel into Perion Outpost.",
        questType: "kill",
        questKind: "travel",
        isRepeatable: false,
        repeatCooldownHours: 0,
        recommendedRank: "E",
        recommendedPartySize: 1,
        objectiveJson: JSON.stringify({
          enemyTemplateId: "blue-snail",
          required: 5,
          destinationLocationId: "loc-nautilus-breakwater"
        }),
        xpReward: 140,
        rewardMesos: 110,
        itemRewardId: null,
        rewardUnlockLocationId: "loc-perion-outpost",
        involvesFollowers: false,
        templatePayloadJson: "{}"
      },
      {
        id: "quest-perion-ridge-sweep",
        name: "Perion Ridge Sweep",
        description: "Hold the ridge line by thinning Dark Stump packs before sunset patrol.",
        questType: "kill",
        questKind: "combat",
        isRepeatable: true,
        repeatCooldownHours: 4,
        recommendedRank: "E",
        recommendedPartySize: 1,
        objectiveJson: JSON.stringify({
          enemyTemplateId: "dark-stump",
          required: 3
        }),
        xpReward: 130,
        rewardMesos: 95,
        itemRewardId: null,
        rewardUnlockLocationId: null,
        involvesFollowers: false,
        templatePayloadJson: "{}"
      }
    ])
    .onConflictDoUpdate({
      target: questTemplates.id,
      set: {
        name: sql`excluded.name`,
        description: sql`excluded.description`,
        questType: sql`excluded.quest_type`,
        questKind: sql`excluded.quest_kind`,
        isRepeatable: sql`excluded.is_repeatable`,
        repeatCooldownHours: sql`excluded.repeat_cooldown_hours`,
        recommendedRank: sql`excluded.recommended_rank`,
        recommendedPartySize: sql`excluded.recommended_party_size`,
        objectiveJson: sql`excluded.objective_json`,
        xpReward: sql`excluded.xp_reward`,
        rewardMesos: sql`excluded.reward_mesos`,
        itemRewardId: sql`excluded.item_reward_id`,
        rewardUnlockLocationId: sql`excluded.reward_unlock_location_id`,
        involvesFollowers: sql`excluded.involves_followers`,
        templatePayloadJson: sql`excluded.template_payload_json`
      }
    });
}

async function seedCanonicalAccessRules() {
  await db
    .insert(locationAccessRules)
    .values([
      {
        id: "access-perion-outpost-charter",
        ruleType: "quest_completion",
        targetWorldLocationId: "loc-perion-outpost",
        targetLocationConnectionId: null,
        targetDungeonTemplateId: null,
        requiredQuestTemplateId: "quest-nautilus-route-charter",
        requiredRank: null,
        requiredItemTemplateId: null,
        requiredFollowerTemplateId: null,
        requiredCompanionTemplateId: null,
        eventKey: null,
        isActive: true,
        configJson: "{}",
        notes: "Perion outpost travel is unlocked after Nautilus route charter clearance."
      },
      {
        id: "access-perion-ridge-min-level",
        ruleType: "min_level",
        targetWorldLocationId: "loc-perion-ridge",
        targetLocationConnectionId: null,
        targetDungeonTemplateId: null,
        requiredQuestTemplateId: null,
        requiredRank: null,
        requiredItemTemplateId: null,
        requiredFollowerTemplateId: null,
        requiredCompanionTemplateId: null,
        eventKey: null,
        isActive: true,
        configJson: JSON.stringify({ minLevel: 3 }),
        notes: "Perion ridge patrol routes assume early-level readiness."
      }
    ])
    .onConflictDoUpdate({
      target: locationAccessRules.id,
      set: {
        ruleType: sql`excluded.rule_type`,
        targetWorldLocationId: sql`excluded.target_world_location_id`,
        targetLocationConnectionId: sql`excluded.target_location_connection_id`,
        targetDungeonTemplateId: sql`excluded.target_dungeon_template_id`,
        requiredQuestTemplateId: sql`excluded.required_quest_template_id`,
        requiredRank: sql`excluded.required_rank`,
        requiredItemTemplateId: sql`excluded.required_item_template_id`,
        requiredFollowerTemplateId: sql`excluded.required_follower_template_id`,
        requiredCompanionTemplateId: sql`excluded.required_companion_template_id`,
        eventKey: sql`excluded.event_key`,
        isActive: sql`excluded.is_active`,
        configJson: sql`excluded.config_json`,
        notes: sql`excluded.notes`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });
}

async function seedQuestObjectiveStepRows() {
  await db
    .insert(questObjectiveSteps)
    .values([
      {
        id: "quest-field-boar-cull-step-1",
        questTemplateId: "quest-field-boar-cull",
        stepIndex: 1,
        stepType: "kill",
        targetMonsterTemplateId: "pig",
        targetNpcTemplateId: null,
        targetWorldLocationId: "loc-henesys-forest-margin",
        targetDungeonTemplateId: null,
        targetItemTemplateId: null,
        requiredCount: 3,
        completionMode: "all",
        payloadJson: JSON.stringify({
          enemyTemplateId: "pig",
          locationId: "loc-henesys-forest-margin"
        })
      },
      {
        id: "quest-ant-tunnel-qualification-step-1",
        questTemplateId: "quest-ant-tunnel-qualification",
        stepIndex: 1,
        stepType: "kill",
        targetMonsterTemplateId: "orange-mushroom",
        targetNpcTemplateId: null,
        targetWorldLocationId: "loc-henesys-forest-margin",
        targetDungeonTemplateId: null,
        targetItemTemplateId: null,
        requiredCount: 2,
        completionMode: "all",
        payloadJson: JSON.stringify({
          enemyTemplateId: "orange-mushroom",
          locationId: "loc-henesys-forest-margin"
        })
      },
      {
        id: "quest-open-road-security-step-1",
        questTemplateId: "quest-open-road-security",
        stepIndex: 1,
        stepType: "escort",
        targetMonsterTemplateId: null,
        targetNpcTemplateId: "guild-receptionist",
        targetWorldLocationId: "loc-henesys-forest-margin",
        targetDungeonTemplateId: null,
        targetItemTemplateId: null,
        requiredCount: 1,
        completionMode: "all",
        payloadJson: JSON.stringify({
          escortNpcId: "guild-receptionist",
          destinationLocationId: "loc-henesys-forest-margin"
        })
      },
      {
        id: "delivery-to-npc-step-1",
        questTemplateId: "delivery-to-npc",
        stepIndex: 1,
        stepType: "delivery",
        targetMonsterTemplateId: null,
        targetNpcTemplateId: "guild-receptionist",
        targetWorldLocationId: "loc-henesys-market",
        targetDungeonTemplateId: null,
        targetItemTemplateId: "mushroom-cap",
        requiredCount: 3,
        completionMode: "all",
        payloadJson: JSON.stringify({
          targetNpcId: "guild-receptionist",
          itemId: "mushroom-cap",
          quantity: 3
        })
      },
      {
        id: "quest-nautilus-breakwater-cull-step-1",
        questTemplateId: "quest-nautilus-breakwater-cull",
        stepIndex: 1,
        stepType: "kill",
        targetMonsterTemplateId: "blue-snail",
        targetNpcTemplateId: null,
        targetWorldLocationId: "loc-nautilus-breakwater",
        targetDungeonTemplateId: null,
        targetItemTemplateId: null,
        requiredCount: 4,
        completionMode: "all",
        payloadJson: JSON.stringify({
          enemyTemplateId: "blue-snail",
          locationId: "loc-nautilus-breakwater"
        })
      },
      {
        id: "quest-nautilus-route-charter-step-1",
        questTemplateId: "quest-nautilus-route-charter",
        stepIndex: 1,
        stepType: "kill",
        targetMonsterTemplateId: "blue-snail",
        targetNpcTemplateId: null,
        targetWorldLocationId: "loc-nautilus-breakwater",
        targetDungeonTemplateId: null,
        targetItemTemplateId: null,
        requiredCount: 5,
        completionMode: "all",
        payloadJson: JSON.stringify({
          enemyTemplateId: "blue-snail",
          locationId: "loc-nautilus-breakwater"
        })
      },
      {
        id: "quest-perion-ridge-sweep-step-1",
        questTemplateId: "quest-perion-ridge-sweep",
        stepIndex: 1,
        stepType: "kill",
        targetMonsterTemplateId: "dark-stump",
        targetNpcTemplateId: null,
        targetWorldLocationId: "loc-perion-ridge",
        targetDungeonTemplateId: null,
        targetItemTemplateId: null,
        requiredCount: 3,
        completionMode: "all",
        payloadJson: JSON.stringify({
          enemyTemplateId: "dark-stump",
          locationId: "loc-perion-ridge"
        })
      }
    ])
    .onConflictDoUpdate({
      target: questObjectiveSteps.id,
      set: {
        questTemplateId: sql`excluded.quest_template_id`,
        stepIndex: sql`excluded.step_index`,
        stepType: sql`excluded.step_type`,
        targetMonsterTemplateId: sql`excluded.target_monster_template_id`,
        targetNpcTemplateId: sql`excluded.target_npc_template_id`,
        targetWorldLocationId: sql`excluded.target_world_location_id`,
        targetDungeonTemplateId: sql`excluded.target_dungeon_template_id`,
        targetItemTemplateId: sql`excluded.target_item_template_id`,
        requiredCount: sql`excluded.required_count`,
        completionMode: sql`excluded.completion_mode`,
        payloadJson: sql`excluded.payload_json`,
        updatedAt: sql`CURRENT_TIMESTAMP`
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
  await seedNpcs();
  await seedCanonicalWorld();
  await seedCanonicalLocationsAndShops();
  await seedCanonicalDungeonsAndHabitats();
  await seedCanonicalCompanionAndFollowerTemplates();
  await seedRecipes();
  await seedQuests();
  await seedCanonicalAccessRules();
  await seedQuestObjectiveStepRows();

  const counts = {
    class_templates: await readCount("class_templates"),
    skill_templates: await readCount("skill_templates"),
    monster_templates: await readCount("monster_templates"),
    item_templates: await readCount("item_templates"),
    recipe_templates: await readCount("recipe_templates"),
    locations: await readCount("locations"),
    world_locations: await readCount("world_locations"),
    location_facilities: await readCount("location_facilities"),
    location_connections: await readCount("location_connections"),
    dungeon_templates: await readCount("dungeon_templates"),
    monster_habitats: await readCount("monster_habitats"),
    quest_templates: await readCount("quest_templates"),
    quest_objective_steps: await readCount("quest_objective_steps"),
    npc_templates: await readCount("npc_templates")
  };

  console.table(counts);
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});
