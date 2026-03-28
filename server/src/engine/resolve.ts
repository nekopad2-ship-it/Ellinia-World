import seedrandom from "seedrandom";
import type { PlayerIntent, ResolvedResult } from "@ellinia/shared";
import { eq } from "drizzle-orm";
import type { db } from "../db/client.js";
import {
  campaignCompanionStates,
  inventoryItems,
  playerState,
  sceneState,
  unlockedSkills
} from "../db/schema.js";
import { applyQuestResolutionPatches } from "../runtime/questRuntime.js";

type ItemType = "weapon" | "armor" | "consumable" | "material" | "quest";
type AttackStat = "str" | "dex" | "int" | "wis" | "none";

export type EnemyInstance = {
  instanceId: string;
  templateId: string;
  name: string;
  hp_current: number;
  hp_max: number;
  ac: number;
  attack_bonus: number;
  damage_base: number;
  damage_stat: AttackStat;
  xp_reward: number;
  entityType?: "monster" | "npc" | "companion" | "story";
};

export type InventoryWithTemplate = {
  id: string;
  itemTemplateId: string;
  quantity: number;
  isEquipped: boolean;
  itemType: ItemType;
  name: string;
  damageBase: number | null;
  damageStat: AttackStat | null;
  acBonus: number | null;
  effectJson: string | null;
};

export type ActiveQuestWithTemplate = {
  id: string;
  questRunId: string;
  runIndex: number;
  campaignId: string;
  questTemplateId: string;
  status: "active" | "completed" | "failed";
  progressJson: string;
  questType:
    | "kill"
    | "delivery"
    | "escort"
    | "investigation"
    | "dungeon_clear"
    | "festival_escort"
    | "rift_response"
    | "travel"
    | "interaction"
    | "hybrid";
  objectiveJson: string;
  xpReward: number;
  rewardMesos: number;
};

export type CampaignResolutionState = {
  campaignId: string;
  turnNumber: number;
  intent: PlayerIntent;
  player: {
    id: string;
    campaignId: string;
    name: string;
    classId: string;
    personality: string;
    hpCurrent: number;
    hpMax: number;
    level: number;
    xpCurrent: number;
    xpToNextLevel: number;
    strength: number;
    dexterity: number;
    constitution: number;
    intelligence: number;
    wisdom: number;
    charisma: number;
    currentLocationId: string;
    mesos: number;
  };
  classTemplate: {
    id: string;
    name: string;
    baseAc: number;
    primaryAttackStat: AttackStat;
    attackBonus: number;
    isSupport: boolean;
  };
  scene: {
    id: string;
    campaignId: string;
    locationId: string;
    activeEnemiesJson: string;
    inCombat: boolean;
    phase: "exploration" | "combat" | "town" | "dialogue" | "rest";
    availableActionsJson: string;
    talkActionLabel: string;
  };
  location: {
    id: string;
    isSafe: boolean;
    restEligible: boolean;
    craftingStations: string[];
  };
  knownLocationIds: string[];
  inventory: InventoryWithTemplate[];
  activeQuests: ActiveQuestWithTemplate[];
  unlockedSkills: Array<{
    id: string;
    skillTemplateId: string;
    name: string;
    description: string;
    cooldownRemaining: number;
    cooldownRounds: number;
    damageBase: number;
    damageStat: AttackStat;
    effectType: "damage" | "buff" | "debuff" | "utility" | "none";
    effectDurationRounds: number;
  }>;
  recipes: Array<{
    id: string;
    name: string;
    station: string;
    requiredClassId: string;
    ingredientsJson: string;
    outputItemTemplateId: string;
    outputQuantity: number;
    description: string;
    outputItemName: string;
  }>;
  companions: Array<{
    id: string;
    npcTemplateId: string;
    name: string;
    personality: string;
    classId: string;
    className: string;
    isSupport: boolean;
    attackBonus: number;
    hpCurrent: number;
    hpMax: number;
    relationshipValue: number;
    isActive: boolean;
    ac: number;
    damageBase: number;
  }>;
};

type ResolutionUpdates = {
  player: Partial<{
    hpCurrent: number;
    xpCurrent: number;
    level: number;
    xpToNextLevel: number;
    currentLocationId: string;
    mesos: number;
  }>;
  scene: Partial<{
    activeEnemiesJson: string;
    inCombat: boolean;
    locationId: string;
    phase: "exploration" | "combat" | "town" | "dialogue" | "rest";
    availableActionsJson: string;
    talkActionLabel: string;
  }>;
  inventory: Array<{
    id: string;
    itemTemplateId?: string;
    quantity?: number;
    isEquipped?: boolean;
    delete?: boolean;
    create?: boolean;
  }>;
  quests: Array<{
    id: string;
    status?: "active" | "completed" | "failed";
    progressJson?: string;
  }>;
  skills: Array<{
    id: string;
    cooldownRemaining: number;
  }>;
  companions: Array<{
    id: string;
    hpCurrent?: number;
    isActive?: boolean;
    relationshipValue?: number;
  }>;
};

export type ResolutionOutput = {
  resolvedResult: ResolvedResult;
  updatedPlayer: CampaignResolutionState["player"];
  updatedScene: CampaignResolutionState["scene"];
  updatedCompanions: CampaignResolutionState["companions"];
  updates: ResolutionUpdates;
};

function getModifier(statValue: number): number {
  return Math.floor((statValue - 10) / 2);
}

function getProficiencyBonus(level: number): number {
  if (level <= 4) return 2;
  if (level <= 8) return 3;
  if (level <= 12) return 4;
  if (level <= 16) return 5;
  return 6;
}

function seededD20(seed: string): number {
  const rng = seedrandom(seed);
  return Math.floor(rng() * 20) + 1;
}

function parseEnemies(activeEnemiesJson: string): EnemyInstance[] {
  try {
    const parsed = JSON.parse(activeEnemiesJson) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => entry as Partial<EnemyInstance>)
      .filter((entry) => !!entry.instanceId)
      .map((entry) => ({
        instanceId: String(entry.instanceId),
        templateId: String(entry.templateId ?? ""),
        name: String(entry.name ?? "Enemy"),
        hp_current: Number(entry.hp_current ?? 0),
        hp_max: Number(entry.hp_max ?? 0),
        ac: Number(entry.ac ?? 10),
        attack_bonus: Number(entry.attack_bonus ?? 0),
        damage_base: Number(entry.damage_base ?? 1),
        damage_stat: (entry.damage_stat ?? "none") as AttackStat,
        xp_reward: Number(entry.xp_reward ?? 0),
        entityType:
          entry.entityType === "monster" ||
          entry.entityType === "npc" ||
          entry.entityType === "companion" ||
          entry.entityType === "story"
            ? entry.entityType
            : undefined
      }));
  } catch {
    return [];
  }
}

function serializeEnemies(enemies: EnemyInstance[]): string {
  return JSON.stringify(enemies);
}

function playerAc(state: CampaignResolutionState): number {
  const armor = state.inventory.find(
    (item) => item.isEquipped && item.itemType === "armor"
  );
  return state.classTemplate.baseAc + (armor?.acBonus ?? 0);
}

function playerAttackStatValue(state: CampaignResolutionState): number {
  const key = state.classTemplate.primaryAttackStat;
  if (key === "str") return state.player.strength;
  if (key === "dex") return state.player.dexterity;
  if (key === "int") return state.player.intelligence;
  if (key === "wis") return state.player.wisdom;
  return 10;
}

function statValue(state: CampaignResolutionState, key: AttackStat): number {
  if (key === "str") return state.player.strength;
  if (key === "dex") return state.player.dexterity;
  if (key === "int") return state.player.intelligence;
  if (key === "wis") return state.player.wisdom;
  return 10;
}

function makeBaseOutput(state: CampaignResolutionState): ResolutionOutput {
  return {
    resolvedResult: {
      success: true,
      rejectionReason: null,
      changes: [],
      rollDetails: null
    },
    updatedPlayer: { ...state.player },
    updatedScene: { ...state.scene },
    updatedCompanions: state.companions.map((companion) => ({ ...companion })),
    updates: {
      player: {},
      scene: {},
      inventory: [],
      quests: [],
      skills: [],
      companions: []
    }
  };
}

function reject(output: ResolutionOutput, reason: string): ResolutionOutput {
  output.resolvedResult.success = false;
  output.resolvedResult.rejectionReason = reason;
  return output;
}

function pushCounterAttacks(
  output: ResolutionOutput,
  state: CampaignResolutionState,
  seedBase: string
): boolean {
  const enemies = parseEnemies(output.updatedScene.activeEnemiesJson);
  if (!output.updatedScene.inCombat || enemies.length === 0) return false;
  if (output.updatedPlayer.hpCurrent <= 0) return false;

  for (const [index, enemy] of enemies.entries()) {
    const aliveCompanions = output.updatedCompanions.filter(
      (companion) => companion.isActive && companion.hpCurrent > 0
    );
    const targetPool: Array<{ type: "player"; id: "player" } | { type: "companion"; id: string }> = [
      { type: "player", id: "player" },
      ...aliveCompanions.map((companion) => ({ type: "companion" as const, id: companion.id }))
    ];
    const targetRoll = seededD20(`${seedBase}:counter-target:${index}:${enemy.instanceId}`);
    const target = targetPool[(targetRoll - 1) % targetPool.length]!;

    const ac =
      target.type === "player"
        ? playerAc(state)
        : output.updatedCompanions.find((companion) => companion.id === target.id)?.ac ?? 10;
    const roll = seededD20(`${seedBase}:counter:${index}:${enemy.instanceId}:${target.id}`);
    const total = roll + enemy.attack_bonus;
    const isCrit = roll === 20;
    const hit = isCrit || total >= ac;

    output.resolvedResult.changes.push({
      type: "counter-attack",
      source: enemy.instanceId,
      target: target.id,
      roll,
      total,
      targetAc: ac,
      hit
    });

    if (!hit) continue;

    let damage = enemy.damage_base;
    if (isCrit) damage *= 2;
    if (target.type === "player") {
      output.updatedPlayer.hpCurrent = Math.max(0, output.updatedPlayer.hpCurrent - damage);
      output.updates.player.hpCurrent = output.updatedPlayer.hpCurrent;
      output.resolvedResult.changes.push({
        type: "hp",
        target: "player",
        delta: -damage,
        source: enemy.instanceId,
        current: output.updatedPlayer.hpCurrent,
        max: output.updatedPlayer.hpMax,
        critical: isCrit
      });

      if (output.updatedPlayer.hpCurrent <= 0) {
        output.updatedPlayer.hpCurrent = 0;
        output.updates.player.hpCurrent = 0;
        output.resolvedResult.changes.push({
          type: "death",
          target: "player",
          playerName: state.player.name
        });
        return true;
      }
    } else {
      const companion = output.updatedCompanions.find((entry) => entry.id === target.id);
      if (!companion) continue;
      companion.hpCurrent = Math.max(0, companion.hpCurrent - damage);
      output.updates.companions.push({
        id: companion.id,
        hpCurrent: companion.hpCurrent
      });
      output.resolvedResult.changes.push({
        type: "companion-hp",
        target: companion.id,
        companionName: companion.name,
        delta: -damage,
        source: enemy.instanceId,
        current: companion.hpCurrent,
        max: companion.hpMax,
        critical: isCrit
      });
      if (companion.hpCurrent <= 0) {
        companion.isActive = false;
        output.updates.companions.push({
          id: companion.id,
          hpCurrent: 0,
          isActive: false
        });
        output.resolvedResult.changes.push({
          type: "companion-death",
          companionId: companion.id,
          companionName: companion.name
        });
      }
    }
  }

  return false;
}

function pushCompanionAutoActions(
  output: ResolutionOutput,
  state: CampaignResolutionState,
  seedBase: string
) {
  let enemies = parseEnemies(output.updatedScene.activeEnemiesJson);
  if (!output.updatedScene.inCombat || enemies.length === 0) return;

  for (const companion of output.updatedCompanions) {
    if (!companion.isActive || companion.hpCurrent <= 0) continue;

    if (companion.classId !== "rogue") {
      output.resolvedResult.changes.push({
        type: "companion-support",
        companionId: companion.id,
        companionName: companion.name,
        detail: `${companion.name} steadies the line and calls out openings.`
      });
      continue;
    }

    if (enemies.length === 0) break;
    const targetRoll = seededD20(`${seedBase}:companion-target:${companion.id}`);
    const index = (targetRoll - 1) % enemies.length;
    const target = enemies[index]!;
    const roll = seededD20(`${seedBase}:companion-attack:${companion.id}`);
    const dexMod = getModifier(12);
    const proficiency = 2;
    const totalModifier = dexMod + proficiency + companion.attackBonus;
    const total = roll + totalModifier;
    const isCrit = roll === 20;
    const hit = isCrit || total >= target.ac;

    if (!hit) {
      output.resolvedResult.changes.push({
        type: "companion-attack",
        companionId: companion.id,
        companionName: companion.name,
        target: target.instanceId,
        targetName: target.name,
        roll,
        total,
        targetAc: target.ac,
        hit: false
      });
      continue;
    }

    let damage = Math.max(1, companion.damageBase + dexMod);
    if (isCrit) damage *= 2;
    const nextHp = target.hp_current - damage;
    enemies[index] = { ...target, hp_current: nextHp };
    output.resolvedResult.changes.push({
      type: "companion-attack",
      companionId: companion.id,
      companionName: companion.name,
      target: target.instanceId,
      targetName: target.name,
      roll,
      total,
      targetAc: target.ac,
      hit: true,
      damage,
      current: Math.max(0, nextHp),
      max: target.hp_max,
      critical: isCrit
    });

    if (nextHp <= 0) {
      enemies = enemies.filter((enemy) => enemy.instanceId !== target.instanceId);
    }
  }

  output.updatedScene.activeEnemiesJson = serializeEnemies(enemies);
  output.updates.scene.activeEnemiesJson = output.updatedScene.activeEnemiesJson;
  if (enemies.length === 0) {
    output.updatedScene.inCombat = false;
    output.updates.scene.inCombat = false;
    output.resolvedResult.changes.push({
      type: "combat-end",
      reason: "all-enemies-defeated"
    });
  }
}

function resolveRest(state: CampaignResolutionState): ResolutionOutput {
  const output = makeBaseOutput(state);
  if (!state.location.restEligible) {
    return reject(output, "You cannot rest here — the danger is too present.");
  }

  output.updatedPlayer.hpCurrent = output.updatedPlayer.hpMax;
  output.updates.player.hpCurrent = output.updatedPlayer.hpCurrent;
  output.resolvedResult.changes.push({
    type: "hp",
    target: "player",
    current: output.updatedPlayer.hpCurrent,
    max: output.updatedPlayer.hpMax
  });
  return output;
}

function resolveRun(state: CampaignResolutionState): ResolutionOutput {
  const output = makeBaseOutput(state);
  if (!state.scene.inCombat) return output;

  const roll = seededD20(`${state.campaignId}:${state.turnNumber}:${state.intent.actionType}`);
  const modifier = getModifier(state.player.dexterity);
  const total = roll + modifier;
  const passed = total >= 12;
  output.resolvedResult.rollDetails = {
    roll,
    modifier,
    total,
    dc: 12,
    outcome: passed ? "success" : "failure"
  };

  if (!passed) {
    return reject(
      output,
      "Your legs find no purchase — the enemy cuts off your escape."
    );
  }

  output.updatedScene.inCombat = false;
  output.updates.scene.inCombat = false;
  output.resolvedResult.changes.push({
    type: "combat-end",
    reason: "escaped"
  });
  return output;
}

function resolveHide(state: CampaignResolutionState): ResolutionOutput {
  const output = makeBaseOutput(state);
  const roll = seededD20(`${state.campaignId}:${state.turnNumber}:${state.intent.actionType}`);
  const modifier = getModifier(state.player.dexterity);
  const total = roll + modifier;
  const passed = total >= 13;
  output.resolvedResult.rollDetails = {
    roll,
    modifier,
    total,
    dc: 13,
    outcome: passed ? "success" : "failure"
  };

  if (!passed) {
    return reject(output, "The shadows offer no cover — you are seen.");
  }

  output.resolvedResult.changes.push({
    type: "status",
    target: "player",
    applied: "hidden"
  });
  return output;
}

function resolveAttack(state: CampaignResolutionState): ResolutionOutput {
  const output = makeBaseOutput(state);
  const targetId = state.intent.targetId;

  if (state.classTemplate.isSupport) {
    return reject(
      output,
      "Something holds you back — not courage, but the deep-worn knowledge of what you are."
    );
  }

  if (!targetId) {
    return reject(output, "There is nothing to attack.");
  }

  const enemies = parseEnemies(state.scene.activeEnemiesJson);
  const index = enemies.findIndex((enemy) => enemy.instanceId === targetId);
  if (index === -1) {
    return reject(output, "There is nothing to attack.");
  }

  const target = enemies[index];
  const roll = seededD20(`${state.campaignId}:${state.turnNumber}:${state.intent.actionType}`);
  const statMod = getModifier(playerAttackStatValue(state));
  const proficiency = getProficiencyBonus(state.player.level);
  const totalModifier = statMod + proficiency + state.classTemplate.attackBonus;
  const total = roll + totalModifier;
  const isCrit = roll === 20;
  const hit = isCrit || total >= target.ac;

  output.resolvedResult.rollDetails = {
    roll,
    modifier: totalModifier,
    total,
    dc: target.ac,
    outcome: hit ? "hit" : "miss"
  };

  if (!hit) {
    return output;
  }

  const weapon =
    state.inventory.find(
      (item) => item.isEquipped && item.itemType === "weapon" && item.damageBase !== null
    ) ?? null;
  let damage = Math.max(1, (weapon?.damageBase ?? 1) + statMod);
  if (isCrit) damage *= 2;

  const nextEnemies = [...enemies];
  const nextHp = target.hp_current - damage;
  nextEnemies[index] = { ...target, hp_current: nextHp };

  output.resolvedResult.changes.push({
    type: "hp",
    target: target.instanceId,
    delta: -damage,
    current: Math.max(0, nextHp),
    max: target.hp_max,
    critical: isCrit
  });

  if (nextHp <= 0) {
    nextEnemies.splice(index, 1);
    output.updatedPlayer.xpCurrent += target.xp_reward;
    output.updates.player.xpCurrent = output.updatedPlayer.xpCurrent;
    output.resolvedResult.changes.push({
      type: "xp",
      delta: target.xp_reward,
      current: output.updatedPlayer.xpCurrent
    });

    const completedQuestXp: Array<{ questId: string; xp: number }> = [];
    const completedQuestMesos: Array<{ questId: string; mesos: number }> = [];
    state.activeQuests
      .filter((quest) => quest.status === "active" && quest.questType === "kill")
      .forEach((quest) => {
        const objective = (() => {
          try {
            return JSON.parse(quest.objectiveJson) as {
              enemyTemplateId?: string;
              required?: number;
            };
          } catch {
            return {};
          }
        })();
        if (objective.enemyTemplateId !== target.templateId) return;

        const progress = (() => {
          try {
            return JSON.parse(quest.progressJson) as { killed?: number; required?: number };
          } catch {
            return {};
          }
        })();

        const required = Number(progress.required ?? objective.required ?? 10);
        const killed = Number(progress.killed ?? 0) + 1;
        const isComplete = killed >= required;
        const nextProgress = {
          killed: Math.min(killed, required),
          required
        };

        output.updates.quests.push({
          id: quest.id,
          progressJson: JSON.stringify(nextProgress),
          status: isComplete ? "completed" : "active"
        });

        if (!isComplete) return;

        output.updatedPlayer.xpCurrent += quest.xpReward;
        output.updates.player.xpCurrent = output.updatedPlayer.xpCurrent;
        completedQuestXp.push({ questId: quest.questTemplateId, xp: quest.xpReward });
        if (quest.rewardMesos > 0) {
          output.updatedPlayer.mesos += quest.rewardMesos;
          output.updates.player.mesos = output.updatedPlayer.mesos;
          completedQuestMesos.push({
            questId: quest.questTemplateId,
            mesos: quest.rewardMesos
          });
        }
      });

      completedQuestXp.forEach((entry) => {
        const mesosAwarded =
          completedQuestMesos.find((mesos) => mesos.questId === entry.questId)?.mesos ?? 0;
        output.resolvedResult.changes.push({
          type: "quest-complete",
          questId: entry.questId,
          xpAwarded: entry.xp,
          mesosAwarded
        });
        output.resolvedResult.changes.push({
          type: "xp",
        delta: entry.xp,
        current: output.updatedPlayer.xpCurrent
      });
    });

    if (output.updatedPlayer.xpCurrent >= output.updatedPlayer.xpToNextLevel) {
      output.updatedPlayer.level += 1;
      output.updatedPlayer.xpToNextLevel *= 2;
      output.updates.player.level = output.updatedPlayer.level;
      output.updates.player.xpToNextLevel = output.updatedPlayer.xpToNextLevel;
      output.resolvedResult.changes.push({
        type: "status",
        target: "player",
        levelUp: true,
        level: output.updatedPlayer.level,
        xpToNextLevel: output.updatedPlayer.xpToNextLevel
      });
    }
  }

  output.updatedScene.activeEnemiesJson = serializeEnemies(nextEnemies);
  output.updates.scene.activeEnemiesJson = output.updatedScene.activeEnemiesJson;
  if (nextEnemies.length === 0) {
    output.updatedScene.inCombat = false;
    output.updates.scene.inCombat = false;
    output.resolvedResult.changes.push({
      type: "combat-end",
      reason: "all-enemies-defeated"
    });
  }

  return output;
}

function resolveUseItem(state: CampaignResolutionState): ResolutionOutput {
  const output = makeBaseOutput(state);
  const itemId = state.intent.itemId;
  if (!itemId) {
    return reject(output, "You reach for something that isn't there.");
  }

  const item = state.inventory.find(
    (entry) => entry.itemTemplateId === itemId && entry.quantity > 0
  );
  if (!item) {
    return reject(output, "You reach for something that isn't there.");
  }

  if (item.itemType !== "consumable") {
    return reject(output, "That is not something you can use that way.");
  }

  const lower = item.name.toLowerCase();
  const companionTarget =
    state.intent.targetId !== null
      ? output.updatedCompanions.find(
          (companion) =>
            companion.id === state.intent.targetId || companion.npcTemplateId === state.intent.targetId
        )
      : undefined;

  if (companionTarget && !lower.includes("healing potion")) {
    return reject(output, "That item cannot be used on a companion.");
  }

  const nextQty = item.quantity - 1;
  output.updates.inventory.push({
    id: item.id,
    quantity: nextQty,
    delete: nextQty <= 0
  });

  if (lower.includes("healing potion")) {
    const effect = item.effectJson ? JSON.parse(item.effectJson) : {};
    const healAmount = Number(effect.hpRestore ?? 10);
    if (companionTarget) {
      companionTarget.hpCurrent = Math.min(companionTarget.hpMax, companionTarget.hpCurrent + healAmount);
      if (companionTarget.hpCurrent > 0) {
        companionTarget.isActive = true;
      }
      output.updates.companions.push({
        id: companionTarget.id,
        hpCurrent: companionTarget.hpCurrent,
        isActive: companionTarget.isActive
      });
      output.resolvedResult.changes.push({
        type: "companion-hp",
        target: companionTarget.id,
        companionName: companionTarget.name,
        delta: healAmount,
        current: companionTarget.hpCurrent,
        max: companionTarget.hpMax
      });
    } else {
      output.updatedPlayer.hpCurrent = Math.min(
        output.updatedPlayer.hpMax,
        output.updatedPlayer.hpCurrent + healAmount
      );
      output.updates.player.hpCurrent = output.updatedPlayer.hpCurrent;
      output.resolvedResult.changes.push({
        type: "hp",
        target: "player",
        delta: healAmount,
        current: output.updatedPlayer.hpCurrent,
        max: output.updatedPlayer.hpMax
      });
    }
  } else if (lower.includes("antidote")) {
    output.resolvedResult.changes.push({
      type: "status",
      target: "player",
      removed: "poison"
    });
  } else {
    return reject(output, "That is not something you can use that way.");
  }

  output.resolvedResult.changes.push({
    type: "item",
    itemId,
    delta: -1,
    quantity: Math.max(0, nextQty)
  });
  return output;
}

function resolveEquip(state: CampaignResolutionState): ResolutionOutput {
  const output = makeBaseOutput(state);
  const itemId = state.intent.itemId;
  if (!itemId) {
    return reject(output, "You cannot equip what you do not have.");
  }

  const matchingItems = state.inventory.filter(
    (item) => item.itemTemplateId === itemId && item.quantity > 0
  );
  const next = matchingItems.find((item) => item.isEquipped) ?? matchingItems[0];
  if (!next) {
    return reject(output, "You cannot equip what you do not have.");
  }

  if (next.itemType !== "weapon" && next.itemType !== "armor") {
    return reject(output, "That is not something you can equip.");
  }

  if (next.isEquipped) {
    output.updates.inventory.push({ id: next.id, isEquipped: false });
    const armorBonus =
      next.itemType === "armor"
        ? 0
        : state.inventory.find(
            (item) => item.isEquipped && item.itemType === "armor" && item.id !== next.id
          )?.acBonus ?? 0;
    output.resolvedResult.changes.push({
      type: "item",
      action: "unequip",
      itemId
    });
    output.resolvedResult.changes.push({
      type: "status",
      target: "player",
      acCurrent: state.classTemplate.baseAc + armorBonus
    });
    return output;
  }

  state.inventory
    .filter((item) => item.isEquipped && item.itemType === next.itemType && item.id !== next.id)
    .forEach((item) => output.updates.inventory.push({ id: item.id, isEquipped: false }));
  output.updates.inventory.push({ id: next.id, isEquipped: true });

  const armorBonus =
    next.itemType === "armor"
      ? next.acBonus ?? 0
      : state.inventory.find((item) => item.isEquipped && item.itemType === "armor")
          ?.acBonus ?? 0;
  output.resolvedResult.changes.push({
    type: "item",
    action: "equip",
    itemId
  });
  output.resolvedResult.changes.push({
    type: "status",
    target: "player",
    acCurrent: state.classTemplate.baseAc + armorBonus
  });
  return output;
}

function resolveCraft(state: CampaignResolutionState): ResolutionOutput {
  const output = makeBaseOutput(state);
  if (state.location.craftingStations.length === 0) {
    return reject(output, "There is no crafting station here.");
  }

  const recipeId = state.intent.itemId;
  if (!recipeId) {
    return reject(output, "You don't know that recipe.");
  }

  const recipe = state.recipes.find((entry) => entry.id === recipeId);
  if (!recipe) {
    return reject(output, "You don't know that recipe.");
  }

  if (recipe.requiredClassId !== state.player.classId) {
    return reject(output, "You lack the skill to use this station.");
  }

  if (!state.location.craftingStations.includes(recipe.station)) {
    return reject(output, "The required station is not available here.");
  }

  const ingredients = (() => {
    try {
      const parsed = JSON.parse(recipe.ingredientsJson) as Array<{
        itemTemplateId?: string;
        quantity?: number;
      }>;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })()
    .map((entry) => ({
      itemTemplateId: String(entry.itemTemplateId ?? ""),
      quantity: Number(entry.quantity ?? 0)
    }))
    .filter((entry) => entry.itemTemplateId.length > 0 && entry.quantity > 0);

  const inventoryByItemId = new Map<string, number>();
  for (const row of state.inventory) {
    inventoryByItemId.set(
      row.itemTemplateId,
      (inventoryByItemId.get(row.itemTemplateId) ?? 0) + row.quantity
    );
  }

  const missingIngredient = ingredients.find(
    (ingredient) => (inventoryByItemId.get(ingredient.itemTemplateId) ?? 0) < ingredient.quantity
  );
  if (missingIngredient) {
    return reject(output, "You are missing the required materials.");
  }

  for (const ingredient of ingredients) {
    let remaining = ingredient.quantity;
    const stacks = state.inventory
      .filter((row) => row.itemTemplateId === ingredient.itemTemplateId && row.quantity > 0)
      .sort((a, b) => b.quantity - a.quantity);

    for (const stack of stacks) {
      if (remaining <= 0) break;
      const take = Math.min(stack.quantity, remaining);
      const nextQty = stack.quantity - take;
      remaining -= take;

      output.updates.inventory.push({
        id: stack.id,
        quantity: nextQty,
        delete: nextQty <= 0
      });
    }

    const quantityBefore = inventoryByItemId.get(ingredient.itemTemplateId) ?? 0;
    const quantityAfter = Math.max(0, quantityBefore - ingredient.quantity);
    inventoryByItemId.set(ingredient.itemTemplateId, quantityAfter);
    output.resolvedResult.changes.push({
      type: "item",
      itemId: ingredient.itemTemplateId,
      delta: -ingredient.quantity,
      quantity: quantityAfter
    });
  }

  const existingOutputStack = state.inventory.find(
    (row) => row.itemTemplateId === recipe.outputItemTemplateId
  );
  if (existingOutputStack) {
    output.updates.inventory.push({
      id: existingOutputStack.id,
      quantity: existingOutputStack.quantity + recipe.outputQuantity
    });
  } else {
    output.updates.inventory.push({
      id: crypto.randomUUID(),
      itemTemplateId: recipe.outputItemTemplateId,
      quantity: recipe.outputQuantity,
      isEquipped: false,
      create: true
    });
  }

  output.resolvedResult.changes.push({
    type: "item",
    itemId: recipe.outputItemTemplateId,
    delta: recipe.outputQuantity,
    quantity:
      (inventoryByItemId.get(recipe.outputItemTemplateId) ?? 0) + recipe.outputQuantity
  });
  output.resolvedResult.changes.push({
    type: "craft",
    recipeId: recipe.id,
    recipeName: recipe.name,
    outputItemName: recipe.outputItemName
  });

  return output;
}

function resolveUseSkill(state: CampaignResolutionState): ResolutionOutput {
  const output = makeBaseOutput(state);
  const skillTemplateId = state.intent.itemId;

  if (!skillTemplateId) {
    return reject(output, "You fail to focus on a skill.");
  }

  const unlockedSkill = state.unlockedSkills.find(
    (entry) => entry.skillTemplateId === skillTemplateId
  );
  if (!unlockedSkill) {
    return reject(output, "You have not unlocked that skill.");
  }

  if (unlockedSkill.cooldownRemaining > 0) {
    return reject(
      output,
      "Your body refuses to move, the skill still exhausted from last round"
    );
  }

  const markCooldown = () => {
    output.updates.skills.push({
      id: unlockedSkill.id,
      cooldownRemaining: unlockedSkill.cooldownRounds
    });
    output.resolvedResult.changes.push({
      type: "cooldown",
      skillId: unlockedSkill.skillTemplateId,
      remaining: unlockedSkill.cooldownRounds
    });
  };

  if (unlockedSkill.effectType === "damage") {
    const targetId = state.intent.targetId;
    if (!targetId) {
      return reject(output, "There is nothing to target.");
    }

    const enemies = parseEnemies(state.scene.activeEnemiesJson);
    const index = enemies.findIndex((enemy) => enemy.instanceId === targetId);
    if (index === -1) {
      return reject(output, "There is nothing to target.");
    }

    const target = enemies[index];
    const roll = seededD20(`${state.campaignId}:${state.turnNumber}:skill:${skillTemplateId}`);
    const statMod = getModifier(statValue(state, unlockedSkill.damageStat));
    const proficiency = getProficiencyBonus(state.player.level);
    const totalModifier = statMod + proficiency + state.classTemplate.attackBonus;
    const total = roll + totalModifier;
    const isCrit = roll === 20;
    const hit = isCrit || total >= target.ac;

    output.resolvedResult.rollDetails = {
      roll,
      modifier: totalModifier,
      total,
      dc: target.ac,
      outcome: hit ? "hit" : "miss"
    };

    markCooldown();

    if (!hit) {
      return output;
    }

    let damage = Math.max(1, unlockedSkill.damageBase + statMod);
    if (isCrit) damage *= 2;
    const nextEnemies = [...enemies];
    const nextHp = target.hp_current - damage;
    nextEnemies[index] = { ...target, hp_current: nextHp };

    output.resolvedResult.changes.push({
      type: "hp",
      target: target.instanceId,
      delta: -damage,
      current: Math.max(0, nextHp),
      max: target.hp_max,
      critical: isCrit,
      source: unlockedSkill.skillTemplateId
    });

    if (nextHp <= 0) {
      nextEnemies.splice(index, 1);
      output.updatedPlayer.xpCurrent += target.xp_reward;
      output.updates.player.xpCurrent = output.updatedPlayer.xpCurrent;
      output.resolvedResult.changes.push({
        type: "xp",
        delta: target.xp_reward,
        current: output.updatedPlayer.xpCurrent
      });
    }

    output.updatedScene.activeEnemiesJson = serializeEnemies(nextEnemies);
    output.updates.scene.activeEnemiesJson = output.updatedScene.activeEnemiesJson;
    if (nextEnemies.length === 0) {
      output.updatedScene.inCombat = false;
      output.updates.scene.inCombat = false;
      output.resolvedResult.changes.push({
        type: "combat-end",
        reason: "all-enemies-defeated"
      });
    }

    return output;
  }

  if (unlockedSkill.effectType === "buff") {
    markCooldown();
    output.resolvedResult.changes.push({
      type: "status",
      target: "player",
      applied: unlockedSkill.skillTemplateId,
      durationRounds: unlockedSkill.effectDurationRounds
    });
    return output;
  }

  if (unlockedSkill.effectType === "debuff") {
    const targetId = state.intent.targetId;
    if (!targetId) {
      return reject(output, "There is nothing to target.");
    }

    const enemies = parseEnemies(state.scene.activeEnemiesJson);
    const target = enemies.find((enemy) => enemy.instanceId === targetId);
    if (!target) {
      return reject(output, "There is nothing to target.");
    }

    markCooldown();
    output.resolvedResult.changes.push({
      type: "status",
      target: target.instanceId,
      applied: unlockedSkill.skillTemplateId,
      durationRounds: unlockedSkill.effectDurationRounds
    });
    return output;
  }

  if (unlockedSkill.effectType === "utility") {
    markCooldown();
    output.resolvedResult.changes.push({
      type: "status",
      target: "player",
      utility: unlockedSkill.skillTemplateId,
      detail: unlockedSkill.description
    });
    return output;
  }

  return reject(output, "That skill cannot be used right now.");
}

function resolveTravel(state: CampaignResolutionState): ResolutionOutput {
  const output = makeBaseOutput(state);

  if (state.scene.inCombat) {
    return reject(output, "You cannot travel during combat.");
  }
  if (!state.intent.targetId) {
    return reject(output, "You hesitate, unsure where to go.");
  }
  if (!state.knownLocationIds.includes(state.intent.targetId)) {
    return reject(output, "You hesitate, unable to place that destination.");
  }
  if (state.intent.targetId === state.scene.locationId) {
    return output;
  }

  output.updatedScene.locationId = state.intent.targetId;
  output.updatedPlayer.currentLocationId = state.intent.targetId;
  output.updates.scene.locationId = state.intent.targetId;
  output.updates.player.currentLocationId = state.intent.targetId;
  output.resolvedResult.changes.push({
    type: "status",
    from: state.scene.locationId,
    to: state.intent.targetId
  });
  return output;
}

export function resolve(intent: PlayerIntent, state: CampaignResolutionState): ResolutionOutput {
  let output: ResolutionOutput;
  if (intent.actionType === "rest") output = resolveRest(state);
  else if (intent.actionType === "run") output = resolveRun(state);
  else if (intent.actionType === "hide") output = resolveHide(state);
  else if (intent.actionType === "attack") output = resolveAttack(state);
  else if (intent.actionType === "use-item") output = resolveUseItem(state);
  else if (intent.actionType === "use-skill") output = resolveUseSkill(state);
  else if (intent.actionType === "equip") output = resolveEquip(state);
  else if (intent.actionType === "craft") output = resolveCraft(state);
  else if (intent.actionType === "travel") output = resolveTravel(state);
  else output = reject(makeBaseOutput(state), "That action cannot be resolved right now.");

  if (intent.actionType === "equip" || intent.actionType === "use-item") {
    return output;
  }

  if (output.updatedScene.inCombat) {
    const diedFromCounter = pushCounterAttacks(
      output,
      state,
      `${state.campaignId}:${state.turnNumber}:${state.intent.actionType}`
    );
    if (diedFromCounter) {
      return output;
    }

    pushCompanionAutoActions(
      output,
      state,
      `${state.campaignId}:${state.turnNumber}:${state.intent.actionType}`
    );
  }

  return output;
}

export async function persistResolution(
  database: typeof db,
  campaignId: string,
  resolution: ResolutionOutput,
  sceneMeta?: {
    phase?: "exploration" | "combat" | "town" | "dialogue" | "rest";
    availableActionsJson?: string;
    talkActionLabel?: string;
  }
) {
  await database.transaction(async (tx) => {
    const playerPatch: Partial<{
      hpCurrent: number;
      xpCurrent: number;
      level: number;
      xpToNextLevel: number;
      currentLocationId: string;
      mesos: number;
    }> = {};
    if (resolution.updates.player.hpCurrent !== undefined) {
      playerPatch.hpCurrent = resolution.updates.player.hpCurrent;
    }
    const hasDeath = resolution.resolvedResult.changes.some((change) => change.type === "death");
    if (hasDeath) {
      playerPatch.hpCurrent = 0;
    }
    if (resolution.updates.player.xpCurrent !== undefined) {
      playerPatch.xpCurrent = resolution.updates.player.xpCurrent;
    }
    if (resolution.updates.player.level !== undefined) {
      playerPatch.level = resolution.updates.player.level;
    }
    if (resolution.updates.player.xpToNextLevel !== undefined) {
      playerPatch.xpToNextLevel = resolution.updates.player.xpToNextLevel;
    }
    if (resolution.updates.player.currentLocationId !== undefined) {
      playerPatch.currentLocationId = resolution.updates.player.currentLocationId;
    }
    if (resolution.updates.player.mesos !== undefined) {
      playerPatch.mesos = resolution.updates.player.mesos;
    }
    if (Object.keys(playerPatch).length > 0) {
      await tx.update(playerState).set(playerPatch).where(eq(playerState.campaignId, campaignId));
    }

    if (
      resolution.updates.scene.locationId !== undefined ||
      resolution.updates.scene.activeEnemiesJson !== undefined ||
      resolution.updates.scene.inCombat !== undefined ||
      sceneMeta?.phase !== undefined ||
      sceneMeta?.availableActionsJson !== undefined ||
      sceneMeta?.talkActionLabel !== undefined
    ) {
      await tx
        .update(sceneState)
        .set({
          locationId: resolution.updates.scene.locationId ?? resolution.updatedScene.locationId,
          activeEnemiesJson:
            resolution.updates.scene.activeEnemiesJson ??
            resolution.updatedScene.activeEnemiesJson,
          inCombat:
            resolution.updates.scene.inCombat ?? resolution.updatedScene.inCombat,
          phase: sceneMeta?.phase ?? resolution.updatedScene.phase,
          availableActionsJson:
            sceneMeta?.availableActionsJson ?? resolution.updatedScene.availableActionsJson,
          talkActionLabel: sceneMeta?.talkActionLabel ?? resolution.updatedScene.talkActionLabel
        })
        .where(eq(sceneState.campaignId, campaignId));
    }

    for (const invPatch of resolution.updates.inventory) {
      if (invPatch.create) {
        if (!invPatch.itemTemplateId || invPatch.quantity === undefined) continue;
        await tx.insert(inventoryItems).values({
          id: invPatch.id,
          campaignId,
          itemTemplateId: invPatch.itemTemplateId,
          quantity: invPatch.quantity,
          isEquipped: invPatch.isEquipped ?? false
        });
        continue;
      }
      if (invPatch.delete) {
        await tx.delete(inventoryItems).where(eq(inventoryItems.id, invPatch.id));
        continue;
      }
      const patch: Partial<{ quantity: number; isEquipped: boolean }> = {};
      if (invPatch.quantity !== undefined) patch.quantity = invPatch.quantity;
      if (invPatch.isEquipped !== undefined) patch.isEquipped = invPatch.isEquipped;
      if (Object.keys(patch).length > 0) {
        await tx.update(inventoryItems).set(patch).where(eq(inventoryItems.id, invPatch.id));
      }
    }

    await applyQuestResolutionPatches({
      database: tx,
      campaignId,
      patches: resolution.updates.quests
    });

    for (const skillPatch of resolution.updates.skills) {
      await tx
        .update(unlockedSkills)
        .set({ cooldownRemaining: skillPatch.cooldownRemaining })
        .where(eq(unlockedSkills.id, skillPatch.id));
    }

    for (const companionPatch of resolution.updates.companions) {
      const patch: Partial<{
        hpCurrent: number;
        isActive: boolean;
        relationshipValue: number;
      }> = {};
      if (companionPatch.hpCurrent !== undefined) patch.hpCurrent = companionPatch.hpCurrent;
      if (companionPatch.isActive !== undefined) patch.isActive = companionPatch.isActive;
      if (companionPatch.relationshipValue !== undefined) {
        patch.relationshipValue = companionPatch.relationshipValue;
      }
      if (Object.keys(patch).length > 0) {
        await tx
          .update(campaignCompanionStates)
          .set(patch)
          .where(eq(campaignCompanionStates.id, companionPatch.id));
      }
    }
  });
}
