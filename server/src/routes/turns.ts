import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import {
  narrationRequestSchema,
  campaignIdParamSchema,
  playerIntentSchema,
  type ResolvedResult,
  type TurnInputMode,
  type TurnRouteResult
} from "@ellinia/shared";
import { db } from "../db/client.js";
import {
  campaignFollowerAssignments,
  campaignLocationUnlocks,
  campaignMemorySummary,
  campaigns,
  campaignCompanionStates,
  characterCards,
  chatMessages,
  classTemplates,
  companionTemplates,
  followerTemplates,
  inventoryItems,
  itemTemplates,
  locationAccessRules,
  locationConnections,
  locations,
  monsterHabitats,
  monsterTemplates,
  npcTemplates,
  personaProfiles,
  playerState,
  questRuns,
  questTemplates,
  recipeTemplates,
  skillTemplates,
  sceneState,
  turnHistory,
  unlockedSkills,
  worldLocations
} from "../db/schema.js";
import { narrateStream } from "../llm/narrate.js";
import { persistResolution, resolve } from "../engine/resolve.js";
import {
  buildAvailableActions,
  derivePhase,
  hasHumanoidCombatTarget,
  serializeAvailableActions,
  type AvailableAction,
  type CampaignPhase
} from "../engine/phase.js";
import { locationEnemyPools, pickRandom } from "../engine/locationEnemyPools.js";
import { routeTurn } from "../llm/turnRouter.js";
import { chooseSpeaker } from "../llm/speakerGovernance.js";
import { buildMemoryContext, rollSummaryText } from "../llm/memoryStack.js";
import { buildTurnMetadata, stringifyMetadata } from "../llm/chatMetadata.js";
import { finalizeLatestWriterVariantGroup } from "../llm/writerVariants.js";
import { getRuntimeLlmConfig } from "../llm/providerRuntime.js";
import { loadActiveQuestsForResolution } from "../runtime/questRuntime.js";

type ExtractionOutput = {
  actionType: string;
  targetId?: string;
  itemId?: string;
  confidence?: "high" | "medium" | "low";
};

type LocationReference = {
  id: string;
  name: string;
  isSafe: boolean;
  restEligible: boolean;
  craftingStations: string | null;
};

type CombatBootstrapNpcRow = {
  id: string;
  name: string;
  hp: number;
  ac: number;
  classAttackBonus: number;
  classId: string;
};

type CombatBootstrapCompanionRow = {
  id: string;
  npcTemplateId: string;
  name: string;
  hpCurrent: number;
  hpMax: number;
  ac: number;
  classAttackBonus: number;
  classId: string;
};

type CombatBootstrapMonsterRow = {
  id: string;
  name: string;
  hp: number;
  ac: number;
  attackBonus: number;
  damageBase: number;
  damageStat: "str" | "dex" | "int" | "wis" | "none";
  xpReward: number;
};

type ActionStateForSceneArgs = {
  scene: {
    inCombat: boolean;
    activeEnemiesJson: string;
  };
  location: {
    isSafe: boolean;
    restEligible: boolean;
    craftingStations: string[];
  };
  routeResolvedMode?: TurnRouteResult["resolvedMode"] | null;
  actionType?: string | null;
  restSucceeded?: boolean;
  companionNameInScene: string | null;
};

type SceneActionState = {
  phase: CampaignPhase;
  availableActions: AvailableAction[];
  talkActionLabel: string;
};

type TurnDonePayload = {
  resolvedResult: ResolvedResult;
  narration: string;
  replyRole?: "narrator" | "char";
  replySpeakerId?: string | null;
  routeResult: TurnRouteResult;
  inputMode: TurnInputMode;
  success?: boolean;
  rejectionReason?: string | null;
};

function deathResponse(playerName: string) {
  return {
    success: false,
    rejectionReason: "death",
    narration: `${playerName} has fallen.`
  } as const;
}

function nonEmptyContent(value: string | null | undefined, fallback: string) {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : fallback;
}

function beginNarrationSse(request: FastifyRequest, reply: FastifyReply) {
  const originHeader = request.headers.origin;
  const accessControlAllowOrigin =
    typeof originHeader === "string" && originHeader.trim().length > 0
      ? originHeader
      : undefined;

  const sseHeaders: Record<string, string> = {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
    Vary: "Origin"
  };
  if (accessControlAllowOrigin) {
    sseHeaders["Access-Control-Allow-Origin"] = accessControlAllowOrigin;
  }

  reply.hijack();
  reply.raw.writeHead(200, sseHeaders);
  reply.raw.flushHeaders?.();
}

function writeNarrationSse(reply: FastifyReply, event: string, payload: Record<string, unknown>) {
  if (reply.raw.writableEnded || reply.raw.destroyed) return;
  reply.raw.write(`event: ${event}\n`);
  reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function closeNarrationSse(reply: FastifyReply) {
  if (reply.raw.writableEnded || reply.raw.destroyed) return;
  reply.raw.end();
}

function finalizeStreamNarration(narration: string, aborted: boolean): string {
  return nonEmptyContent(
    narration,
    aborted
      ? "The response trails off before the thought is finished."
      : "The action resolves."
  );
}

function bridgeNarration(args: {
  actionType: string;
  success: boolean;
  rejectionReason: string | null;
}) {
  if (!args.success && args.rejectionReason) return args.rejectionReason;
  if (args.actionType === "equip" || args.actionType === "use-item") {
    return "The action is carried out in practiced silence.";
  }
  return "The action resolves.";
}

function normalizeInputMode(intent: { source: string; inputMode?: TurnInputMode }): TurnInputMode {
  if (intent.inputMode) return intent.inputMode;
  if (intent.source === "button" || intent.source === "command-word") return "act";
  return "free-story";
}

function parseActiveEnemies(activeEnemiesJson: string) {
  try {
    const parsed = JSON.parse(activeEnemiesJson) as Array<{
      instanceId: string;
      name: string;
    }>;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function canonicalizeLocationText(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stripLeadingArticles(value: string): string {
  return value.replace(/^(the|a|an)\s+/i, "").trim();
}

function buildLocationAliasMap(locationRows: LocationReference[]): Map<string, string> {
  const aliasMap = new Map<string, string>();

  const addAlias = (alias: string, locationId: string) => {
    const normalized = stripLeadingArticles(canonicalizeLocationText(alias));
    if (!normalized) return;
    aliasMap.set(normalized, locationId);
  };

  for (const locationRow of locationRows) {
    addAlias(locationRow.id, locationRow.id);
    addAlias(locationRow.id.replace(/-/g, " "), locationRow.id);
    addAlias(locationRow.name, locationRow.id);
  }

  return aliasMap;
}

function resolveLocationIdFromText(
  text: string,
  aliasMap: Map<string, string>
): string | null {
  const normalizedText = stripLeadingArticles(canonicalizeLocationText(text));
  if (!normalizedText) return null;

  const directMatch = aliasMap.get(normalizedText);
  if (directMatch) return directMatch;

  const padded = ` ${normalizedText} `;
  let bestMatch: { id: string; length: number } | null = null;
  for (const [alias, id] of aliasMap) {
    if (alias.length < 3) continue;
    if (!padded.includes(` ${alias} `)) continue;
    if (!bestMatch || alias.length > bestMatch.length) {
      bestMatch = { id, length: alias.length };
    }
  }

  return bestMatch?.id ?? null;
}

function resolveCanonicalTravelTargetId(args: {
  targetId: string | null | undefined;
  rawText: string | null | undefined;
  locationRows: LocationReference[];
}): string | null {
  const aliasMap = buildLocationAliasMap(args.locationRows);

  if (args.targetId) {
    const fromTarget = resolveLocationIdFromText(args.targetId, aliasMap);
    if (fromTarget) return fromTarget;
  }

  if (!args.rawText) return null;

  const fromRawText = resolveLocationIdFromText(args.rawText, aliasMap);
  if (fromRawText) return fromRawText;

  const toPhrase = args.rawText.match(
    /\b(?:travel|go|move|head)\s+(?:to|toward|towards)\s+([^,.!?;]+)/i
  );
  if (toPhrase?.[1]) {
    const fromPhrase = resolveLocationIdFromText(toPhrase[1], aliasMap);
    if (fromPhrase) return fromPhrase;
  }

  return null;
}

function parseCraftingStationsJson(value: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(value ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.map((entry) => String(entry)) : [];
  } catch {
    return [];
  }
}

function parseAccessRuleConfig(value: string | null | undefined): { minLevel?: number } {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    const minLevel =
      typeof record.minLevel === "number"
        ? Math.max(1, Math.floor(record.minLevel))
        : undefined;
    return { minLevel };
  } catch {
    return {};
  }
}

function parseSceneEnemiesJson(activeEnemiesJson: string): Array<{
  instanceId: string;
  templateId: string;
  name: string;
  hp_current: number;
  hp_max: number;
  ac: number;
  attack_bonus: number;
  damage_base: number;
  damage_stat: "str" | "dex" | "int" | "wis" | "none";
  xp_reward: number;
  entityType?: "monster" | "npc" | "companion" | "story";
}> {
  try {
    const parsed = JSON.parse(activeEnemiesJson) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((entry) => {
      const row = entry as Record<string, unknown>;
      const entityType =
        row.entityType === "monster" ||
        row.entityType === "npc" ||
        row.entityType === "companion" ||
        row.entityType === "story"
          ? row.entityType
          : undefined;
      return {
        instanceId: String(row.instanceId ?? crypto.randomUUID()),
        templateId: String(row.templateId ?? ""),
        name: String(row.name ?? "Enemy"),
        hp_current: Number(row.hp_current ?? 1),
        hp_max: Number(row.hp_max ?? 1),
        ac: Number(row.ac ?? 10),
        attack_bonus: Number(row.attack_bonus ?? 0),
        damage_base: Number(row.damage_base ?? 1),
        damage_stat: (row.damage_stat ?? "str") as "str" | "dex" | "int" | "wis" | "none",
        xp_reward: Number(row.xp_reward ?? 0),
        entityType
      };
    });
  } catch {
    return [];
  }
}

function buildActionStateForScene(args: ActionStateForSceneArgs): SceneActionState {
  const phase = derivePhase({
    inCombat: args.scene.inCombat,
    locationIsSafe: args.location.isSafe,
    routeResolvedMode: args.routeResolvedMode ?? null,
    actionType: args.actionType ?? null,
    restSucceeded: args.restSucceeded
  });
  const availableActions = buildAvailableActions({
    phase,
    inCombat: args.scene.inCombat,
    locationIsSafe: args.location.isSafe,
    restEligible: args.location.restEligible,
    craftingStations: args.location.craftingStations,
    hasHumanoidCombatTarget: hasHumanoidCombatTarget(args.scene.activeEnemiesJson),
    companionNameInScene: args.companionNameInScene
  });
  return {
    phase,
    availableActions,
    talkActionLabel: availableActions.find((entry) => entry.id === "talk")?.label ?? "Talk"
  };
}

function canonicalizeEntityText(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function enemyFromMonster(template: CombatBootstrapMonsterRow) {
  return {
    instanceId: crypto.randomUUID(),
    templateId: template.id,
    name: template.name,
    hp_current: template.hp,
    hp_max: template.hp,
    ac: template.ac,
    attack_bonus: template.attackBonus,
    damage_base: template.damageBase,
    damage_stat: template.damageStat,
    xp_reward: template.xpReward,
    entityType: "monster" as const
  };
}

function enemyFromNpc(row: CombatBootstrapNpcRow) {
  return {
    instanceId: crypto.randomUUID(),
    templateId: `npc:${row.id}`,
    name: row.name,
    hp_current: row.hp,
    hp_max: row.hp,
    ac: row.ac,
    attack_bonus: row.classAttackBonus,
    damage_base: 4,
    damage_stat: row.classId === "wizard" || row.classId === "alchemist" ? "int" : "str",
    xp_reward: 0,
    entityType: "npc" as const
  };
}

function enemyFromCompanion(row: CombatBootstrapCompanionRow) {
  return {
    instanceId: crypto.randomUUID(),
    templateId: `companion:${row.npcTemplateId}`,
    name: row.name,
    hp_current: row.hpCurrent,
    hp_max: row.hpMax,
    ac: row.ac,
    attack_bonus: row.classAttackBonus,
    damage_base: row.classId === "rogue" ? 5 : 3,
    damage_stat: row.classId === "wizard" || row.classId === "alchemist" ? "int" : "str",
    xp_reward: 0,
    entityType: "companion" as const
  };
}

function bootstrapAttackCombat(args: {
  intent: {
    actionType: string;
    targetId: string | null;
    rawText?: string | null;
  };
  scene: {
    inCombat: boolean;
    locationId: string;
    activeEnemiesJson: string;
  };
  monsters: CombatBootstrapMonsterRow[];
  npcs: CombatBootstrapNpcRow[];
  companions: CombatBootstrapCompanionRow[];
  fallbackMonsterIds?: string[];
}): {
  scene: {
    inCombat: boolean;
    locationId: string;
    activeEnemiesJson: string;
  };
  targetId: string | null;
} {
  if (args.intent.actionType !== "attack") {
    return {
      scene: args.scene,
      targetId: args.intent.targetId
    };
  }

  const existingEnemies = parseSceneEnemiesJson(args.scene.activeEnemiesJson);
  if (args.scene.inCombat) {
    return {
      scene: args.scene,
      targetId: args.intent.targetId ?? existingEnemies[0]?.instanceId ?? null
    };
  }

  const byTargetId = (() => {
    const targetId = args.intent.targetId;
    if (!targetId) return null;

    const companion =
      args.companions.find((entry) => entry.id === targetId) ??
      args.companions.find((entry) => entry.npcTemplateId === targetId);
    if (companion) return enemyFromCompanion(companion);

    const npc = args.npcs.find((entry) => entry.id === targetId);
    if (npc) return enemyFromNpc(npc);

    const monster = args.monsters.find((entry) => entry.id === targetId);
    if (monster) return enemyFromMonster(monster);

    return null;
  })();

  const byRawText = (() => {
    const rawText = canonicalizeEntityText(args.intent.rawText ?? "");
    if (!rawText) return null;

    const companion = args.companions.find((entry) =>
      rawText.includes(canonicalizeEntityText(entry.name))
    );
    if (companion) return enemyFromCompanion(companion);

    const npc = args.npcs.find((entry) => rawText.includes(canonicalizeEntityText(entry.name)));
    if (npc) return enemyFromNpc(npc);

    const monster = args.monsters.find((entry) =>
      rawText.includes(canonicalizeEntityText(entry.name))
    );
    if (monster) return enemyFromMonster(monster);

    return null;
  })();

  const fallbackMonster = (() => {
    const pool = args.fallbackMonsterIds ?? locationEnemyPools[args.scene.locationId] ?? [];
    if (pool.length === 0) return null;
    const selectedMonsterIds = pickRandom(pool, 1);
    const selectedMonsterId = selectedMonsterIds[0];
    if (!selectedMonsterId) return null;
    const monster = args.monsters.find((entry) => entry.id === selectedMonsterId);
    return monster ? enemyFromMonster(monster) : null;
  })();

  const combatant = byTargetId ?? byRawText ?? fallbackMonster;
  if (!combatant) {
    return {
      scene: args.scene,
      targetId: args.intent.targetId
    };
  }

  return {
    scene: {
      ...args.scene,
      inCombat: true,
      activeEnemiesJson: JSON.stringify([combatant])
    },
    targetId: combatant.instanceId
  };
}

async function writeTurnTranscript(args: {
  campaignId: string;
  turnNumber: number | null;
  actionType: string;
  inputMode: TurnInputMode;
  routeResult: TurnRouteResult;
  userContent: string | null | undefined;
  responseContent: string | null | undefined;
  responseRole: "narrator" | "char";
  responseSpeakerId?: string | null;
  memoryTrace?: {
    essentialsCount: number;
    triggeredLoreIds: string[];
    canonSliceIds: string[];
    rollingSummaryTurn: number | null;
  };
}) {
  await finalizeLatestWriterVariantGroup(args.campaignId);

  const now = Date.now();
  const baseMetadata = buildTurnMetadata({
    actionType: args.actionType,
    inputMode: args.inputMode,
    routeResult: args.routeResult,
    responseRole: args.responseRole,
    responseSpeakerId: args.responseSpeakerId ?? null,
    memoryTrace: args.memoryTrace
  });

  await db.insert(chatMessages).values({
    id: crypto.randomUUID(),
    campaignId: args.campaignId,
    turnNumber: args.turnNumber,
    role: "user",
    speakerId: null,
    content: nonEmptyContent(args.userContent, `Action: ${args.actionType}`),
    metadataJson: stringifyMetadata(baseMetadata),
    createdAt: new Date(now).toISOString()
  });
  await db.insert(chatMessages).values({
    id: crypto.randomUUID(),
    campaignId: args.campaignId,
    turnNumber: args.turnNumber,
    role: args.responseRole,
    speakerId: args.responseSpeakerId ?? null,
    content: nonEmptyContent(args.responseContent, "The action resolves."),
    metadataJson: stringifyMetadata(baseMetadata),
    createdAt: new Date(now + 1).toISOString()
  });
}

function extractJsonObject(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return text.slice(firstBrace, lastBrace + 1);
  }
  return text.trim();
}

async function extractIntentFromFreeform(args: {
  rawText: string;
  nearbyEntities: Array<{ id: string; name: string }>;
  inventoryItems: Array<{ id: string; name: string }>;
  locations: LocationReference[];
}): Promise<ExtractionOutput | null> {
  const runtime = await getRuntimeLlmConfig("extractor").catch(() => null);
  if (!runtime) return null;

  const prompt = `[SYSTEM]
You are a game action parser for Ellinia RPG.
Your job is to read what the player typed and return
a structured action in JSON only.
Return nothing except valid JSON. No explanation,
no preamble, no markdown.

[KNOWN ACTION TYPES]
attack, run, hide, use-item, equip, craft, talk,
inspect, give, rest, travel, call-for-help, use-skill

[PLAYER INPUT]
${args.rawText}

[AVAILABLE TARGETS]
${JSON.stringify(args.nearbyEntities)}

[AVAILABLE ITEMS]
${JSON.stringify(args.inventoryItems)}

[AVAILABLE LOCATIONS]
${JSON.stringify(args.locations)}

[EXPECTED OUTPUT FORMAT]
{
  "actionType": "attack",
  "targetId": "ribbon-pig-1",
  "itemId": "bronze-dagger-1",
  "confidence": "high" | "medium" | "low"
}
If you cannot confidently parse an action, return:
{
  "actionType": "unknown",
  "confidence": "low"
}
For travel actions, use a canonical location id from [AVAILABLE LOCATIONS] as targetId when possible.`;

  const response = await fetch(runtime.chatCompletionsUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${runtime.apiKey}`
    },
    body: JSON.stringify({
      model: runtime.model,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 180,
      temperature: 0.2,
      top_p: 1.0
    })
  });

  if (!response.ok) return null;
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) return null;

  try {
    return JSON.parse(extractJsonObject(content)) as ExtractionOutput;
  } catch {
    return null;
  }
}

function toBaseResolvedResult(): ResolvedResult {
  return {
    success: true,
    rejectionReason: null,
    changes: [],
    rollDetails: null
  };
}

async function upsertRollingSummary(args: {
  campaignId: string;
  turnNumber: number;
  playerInput: string;
  responseContent: string;
  existingSummary: string | null;
}) {
  const summaryText = rollSummaryText({
    existingSummary: args.existingSummary,
    turnNumber: args.turnNumber,
    playerInput: args.playerInput,
    responseContent: args.responseContent
  });

  await db
    .insert(campaignMemorySummary)
    .values({
      campaignId: args.campaignId,
      summaryText,
      basedOnTurnNumber: args.turnNumber
    })
    .onConflictDoUpdate({
      target: campaignMemorySummary.campaignId,
      set: {
        summaryText,
        basedOnTurnNumber: args.turnNumber,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });
}

export const turnsRoute: FastifyPluginAsync = async (app) => {
  app.post("/campaigns/:id/turn", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const bodyResult = playerIntentSchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const { id } = paramsResult.data;
    const intent = bodyResult.data;
    const inputMode = normalizeInputMode(intent);
    let streamStarted = false;
    let activeNarrationAbortController: AbortController | null = null;
    let responseClosed = false;

    reply.raw.once("close", () => {
      responseClosed = true;
      activeNarrationAbortController?.abort();
    });

    const streamNarrationForTurn = async (args: {
      narrationRequest: Parameters<typeof narrateStream>[0];
      replyRole: "narrator" | "char";
      replySpeakerId?: string | null;
    }) => {
      if (!streamStarted) {
        beginNarrationSse(request, reply);
        streamStarted = true;
      }
      writeNarrationSse(reply, "ready", {
        replyRole: args.replyRole,
        replySpeakerId: args.replySpeakerId ?? null
      });

      const abortController = new AbortController();
      activeNarrationAbortController = abortController;
      try {
        return await narrateStream(args.narrationRequest, {
          campaignId: id,
          signal: abortController.signal,
          onToken: (token) => {
            if (!token) return;
            writeNarrationSse(reply, "token", { token });
          }
        });
      } finally {
        if (activeNarrationAbortController === abortController) {
          activeNarrationAbortController = null;
        }
      }
    };

    const finalizeTurnResponse = (payload: TurnDonePayload) => {
      if (!streamStarted) {
        return reply.status(200).send(payload);
      }

      if (!responseClosed && !reply.raw.writableEnded && !reply.raw.destroyed) {
        writeNarrationSse(reply, "done", payload);
      }
      closeNarrationSse(reply);
      return;
    };

    try {
      const [campaign] = await db
        .select({
          id: campaigns.id,
          name: campaigns.name,
          characterCardId: campaigns.characterCardId,
          personaId: campaigns.personaId
        })
        .from(campaigns)
        .where(eq(campaigns.id, id))
        .limit(1);

      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }
      if (!campaign.characterCardId) {
        return reply.status(409).send({
          code: "campaign_character_required",
          error:
            "This campaign has no selected character thread owner. Attach a character to continue."
        });
      }

      const [player] = await db
        .select()
        .from(playerState)
        .where(eq(playerState.campaignId, id))
        .limit(1);

      const [scene] = await db
        .select()
        .from(sceneState)
        .where(eq(sceneState.campaignId, id))
        .limit(1);

      if (!player || !scene) {
        return reply.status(404).send({ error: "Campaign runtime state not found." });
      }

      const [classTemplate] = await db
        .select()
        .from(classTemplates)
        .where(eq(classTemplates.id, player.classId))
        .limit(1);

      const [currentLocationMechanics] = await db
        .select({
          id: locations.id,
          name: locations.name,
          isSafe: locations.isSafe,
          restEligible: locations.restEligible,
          craftingStations: locations.craftingStations
        })
        .from(locations)
        .where(eq(locations.id, scene.locationId))
        .limit(1);

      if (!classTemplate || !currentLocationMechanics) {
        return reply.status(404).send({ error: "Class or location data missing." });
      }

      const unlockRows = await db
        .select({
          worldLocationId: campaignLocationUnlocks.worldLocationId,
          unlockStatus: campaignLocationUnlocks.unlockStatus
        })
        .from(campaignLocationUnlocks)
        .where(eq(campaignLocationUnlocks.campaignId, id));
      const unlockByLocationId = new Map(
        unlockRows.map((entry) => [entry.worldLocationId, entry.unlockStatus] as const)
      );

      const graphEdges = await db
        .select({
          id: locationConnections.id,
          fromLocationId: locationConnections.fromLocationId,
          toLocationId: locationConnections.toLocationId
        })
        .from(locationConnections)
        .where(
          or(
            eq(locationConnections.fromLocationId, scene.locationId),
            eq(locationConnections.toLocationId, scene.locationId)
          )
        );

      const travelCandidateIds = new Set<string>([scene.locationId]);
      for (const edge of graphEdges) {
        if (edge.fromLocationId === scene.locationId) {
          travelCandidateIds.add(edge.toLocationId);
        } else if (edge.toLocationId === scene.locationId) {
          travelCandidateIds.add(edge.fromLocationId);
        }
      }

      const travelCandidateList = [...travelCandidateIds];
      const accessRuleRows =
        travelCandidateList.length > 0
          ? await db
              .select({
                targetWorldLocationId: locationAccessRules.targetWorldLocationId,
                requiredQuestTemplateId: locationAccessRules.requiredQuestTemplateId,
                configJson: locationAccessRules.configJson
              })
              .from(locationAccessRules)
              .where(
                and(
                  eq(locationAccessRules.isActive, true),
                  inArray(locationAccessRules.targetWorldLocationId, travelCandidateList)
                )
              )
          : [];
      const accessRulesByLocationId = new Map<
        string,
        Array<{
          requiredQuestTemplateId: string | null;
          configJson: string;
        }>
      >();
      for (const rule of accessRuleRows) {
        if (!rule.targetWorldLocationId) continue;
        const bucket = accessRulesByLocationId.get(rule.targetWorldLocationId) ?? [];
        bucket.push({
          requiredQuestTemplateId: rule.requiredQuestTemplateId,
          configJson: rule.configJson
        });
        accessRulesByLocationId.set(rule.targetWorldLocationId, bucket);
      }

      const completedQuestRows = await db
        .select({ questTemplateId: questRuns.questTemplateId })
        .from(questRuns)
        .where(and(eq(questRuns.campaignId, id), eq(questRuns.status, "completed")));
      const completedQuestTemplateIds = new Set(
        completedQuestRows.map((entry) => entry.questTemplateId)
      );

      const accessByLocationId = new Map<
        string,
        {
          isAccessible: boolean;
          blockedReason: string | null;
        }
      >();
      for (const locationId of travelCandidateList) {
        const rules = accessRulesByLocationId.get(locationId) ?? [];
        let blockedReason: string | null = null;

        for (const rule of rules) {
          if (
            rule.requiredQuestTemplateId &&
            !completedQuestTemplateIds.has(rule.requiredQuestTemplateId)
          ) {
            blockedReason = "quest_requirement";
            break;
          }
          const config = parseAccessRuleConfig(rule.configJson);
          if (config.minLevel !== undefined && player.level < config.minLevel) {
            blockedReason = "level_requirement";
            break;
          }
        }

        accessByLocationId.set(locationId, {
          isAccessible: blockedReason === null,
          blockedReason
        });
      }

      const canonicalTravelRows =
        travelCandidateList.length > 0
          ? await db
              .select({
                id: worldLocations.id,
                name: worldLocations.name,
                isUnlockedByDefault: worldLocations.isUnlockedByDefault
              })
              .from(worldLocations)
              .where(inArray(worldLocations.id, travelCandidateList))
          : [];

      const canonicalTravelIdSet = new Set(canonicalTravelRows.map((entry) => entry.id));
      const mechanicalTravelRows =
        travelCandidateList.length > 0
          ? await db
              .select({
                id: locations.id,
                name: locations.name,
                isSafe: locations.isSafe,
                restEligible: locations.restEligible,
                craftingStations: locations.craftingStations
              })
              .from(locations)
              .where(inArray(locations.id, travelCandidateList))
          : [];
      const mechanicalByLocationId = new Map(
        mechanicalTravelRows.map((entry) => [entry.id, entry] as const)
      );

      const locationRows: LocationReference[] = canonicalTravelRows
        .filter((entry) => {
          if (entry.id === scene.locationId) return true;
          const access = accessByLocationId.get(entry.id);
          if (access && !access.isAccessible) return false;
          const unlockedStatus = unlockByLocationId.get(entry.id);
          if (unlockedStatus === "discovered" || unlockedStatus === "unlocked") return true;
          return entry.isUnlockedByDefault;
        })
        .map((entry) => {
          const mechanics = mechanicalByLocationId.get(entry.id);
          return {
            id: entry.id,
            name: entry.name,
            isSafe: mechanics?.isSafe ?? false,
            restEligible: mechanics?.restEligible ?? false,
            craftingStations: mechanics?.craftingStations ?? "[]"
          };
        })
        .filter((entry) => entry.id === scene.locationId || canonicalTravelIdSet.has(entry.id));

      if (!locationRows.some((entry) => entry.id === scene.locationId)) {
        locationRows.unshift({
          id: scene.locationId,
          name: currentLocationMechanics.name,
          isSafe: currentLocationMechanics.isSafe,
          restEligible: currentLocationMechanics.restEligible,
          craftingStations: currentLocationMechanics.craftingStations
        });
      }

      const locationById = new Map(locationRows.map((entry) => [entry.id, entry]));
      const location = locationById.get(scene.locationId) ?? {
        id: currentLocationMechanics.id,
        name: currentLocationMechanics.name,
        isSafe: currentLocationMechanics.isSafe,
        restEligible: currentLocationMechanics.restEligible,
        craftingStations: currentLocationMechanics.craftingStations
      };

      const inventory = await db
        .select({
          id: inventoryItems.id,
          itemTemplateId: inventoryItems.itemTemplateId,
          quantity: inventoryItems.quantity,
          isEquipped: inventoryItems.isEquipped,
          itemType: itemTemplates.itemType,
          name: itemTemplates.name,
          damageBase: itemTemplates.damageBase,
          damageStat: itemTemplates.damageStat,
          acBonus: itemTemplates.acBonus,
          effectJson: itemTemplates.effectJson
        })
        .from(inventoryItems)
        .innerJoin(itemTemplates, eq(inventoryItems.itemTemplateId, itemTemplates.id))
        .where(eq(inventoryItems.campaignId, id));

      const unlockedSkillRows = await db
        .select({
          id: unlockedSkills.id,
          skillTemplateId: unlockedSkills.skillTemplateId,
          cooldownRemaining: unlockedSkills.cooldownRemaining,
          name: skillTemplates.name,
          description: skillTemplates.description,
          cooldownRounds: skillTemplates.cooldownRounds,
          damageBase: skillTemplates.damageBase,
          damageStat: skillTemplates.damageStat,
          effectType: skillTemplates.effectType,
          effectDurationRounds: skillTemplates.effectDurationRounds
        })
        .from(unlockedSkills)
        .innerJoin(skillTemplates, eq(unlockedSkills.skillTemplateId, skillTemplates.id))
        .where(eq(unlockedSkills.campaignId, id));

      const activeQuests = await loadActiveQuestsForResolution(db, id);

      const recipes = await db
        .select({
          id: recipeTemplates.id,
          name: recipeTemplates.name,
          station: sql<string>`coalesce(${recipeTemplates.station}, 'forge')`,
          requiredClassId:
            sql<string>`coalesce(${recipeTemplates.requiredClassId}, ${recipeTemplates.requiredClass})`,
          ingredientsJson: recipeTemplates.ingredientsJson,
          outputItemTemplateId:
            sql<string>`coalesce(${recipeTemplates.outputItemTemplateId}, ${recipeTemplates.outputItemId})`,
          outputQuantity: recipeTemplates.outputQuantity,
          description: sql<string>`coalesce(${recipeTemplates.description}, 'A crafted item.')`,
          outputItemName: itemTemplates.name
        })
        .from(recipeTemplates)
        .leftJoin(
          itemTemplates,
          eq(
            itemTemplates.id,
            sql<string>`coalesce(${recipeTemplates.outputItemTemplateId}, ${recipeTemplates.outputItemId})`
          )
        );

      const activeEnemies = parseActiveEnemies(scene.activeEnemiesJson);

      const recentTurns = await db
        .select({
          turnNumber: turnHistory.turnNumber,
          playerInput: turnHistory.playerInput,
          narration: turnHistory.narration
        })
        .from(turnHistory)
        .where(eq(turnHistory.campaignId, id))
        .orderBy(desc(turnHistory.turnNumber))
        .limit(5);

      const [lastTurn] = await db
        .select({ turnNumber: turnHistory.turnNumber })
        .from(turnHistory)
        .where(eq(turnHistory.campaignId, id))
        .orderBy(desc(turnHistory.turnNumber))
        .limit(1);

      const [rollingSummaryRow] = await db
        .select({
          summaryText: campaignMemorySummary.summaryText,
          basedOnTurnNumber: campaignMemorySummary.basedOnTurnNumber
        })
        .from(campaignMemorySummary)
        .where(eq(campaignMemorySummary.campaignId, id))
        .limit(1);

      const companions = await db
        .select({
          id: campaignCompanionStates.id,
          npcTemplateId: campaignCompanionStates.npcTemplateId,
          name: npcTemplates.name,
          personality: npcTemplates.personality,
          className: classTemplates.name,
          classId: classTemplates.id,
          classIsSupport: classTemplates.isSupport,
          classAttackBonus: classTemplates.attackBonus,
          hpCurrent: campaignCompanionStates.hpCurrent,
          hpMax: campaignCompanionStates.hpMax,
          relationshipValue: campaignCompanionStates.relationshipValue,
          isActive: campaignCompanionStates.isActive,
          ac: npcTemplates.ac
        })
        .from(campaignCompanionStates)
        .innerJoin(npcTemplates, eq(campaignCompanionStates.npcTemplateId, npcTemplates.id))
        .innerJoin(classTemplates, eq(npcTemplates.classId, classTemplates.id))
        .where(
          and(
            eq(campaignCompanionStates.campaignId, id),
            eq(campaignCompanionStates.isActive, true)
          )
        );

      const npcCombatRows = await db
        .select({
          id: npcTemplates.id,
          name: npcTemplates.name,
          hp: npcTemplates.hp,
          ac: npcTemplates.ac,
          classAttackBonus: classTemplates.attackBonus,
          classId: classTemplates.id
        })
        .from(npcTemplates)
        .innerJoin(classTemplates, eq(npcTemplates.classId, classTemplates.id))
        .where(eq(npcTemplates.isCompanion, false));

      const habitatRows = await db
        .select({
          monsterTemplateId: monsterHabitats.monsterTemplateId
        })
        .from(monsterHabitats)
        .where(eq(monsterHabitats.worldLocationId, scene.locationId));
      const habitatMonsterIds = [...new Set(habitatRows.map((entry) => entry.monsterTemplateId))];

      const monsterCombatRows =
        habitatMonsterIds.length > 0
          ? await db
              .select({
                id: monsterTemplates.id,
                name: monsterTemplates.name,
                hp: monsterTemplates.hp,
                ac: monsterTemplates.ac,
                attackBonus: monsterTemplates.attackBonus,
                damageBase: monsterTemplates.damageBase,
                damageStat: monsterTemplates.damageStat,
                xpReward: monsterTemplates.xpReward
              })
              .from(monsterTemplates)
              .where(inArray(monsterTemplates.id, habitatMonsterIds))
          : await db
              .select({
                id: monsterTemplates.id,
                name: monsterTemplates.name,
                hp: monsterTemplates.hp,
                ac: monsterTemplates.ac,
                attackBonus: monsterTemplates.attackBonus,
                damageBase: monsterTemplates.damageBase,
                damageStat: monsterTemplates.damageStat,
                xpReward: monsterTemplates.xpReward
              })
              .from(monsterTemplates);

      const [activeCharacterRow] = await db
        .select({
          id: characterCards.id,
          name: characterCards.name,
          personality: characterCards.personality,
          description: characterCards.description,
          scenario: characterCards.scenario,
          backstory: characterCards.backstory,
          classId: characterCards.classId,
          first_message: characterCards.firstMessage,
          example_messages: characterCards.exampleMessages
        })
        .from(characterCards)
        .where(eq(characterCards.id, campaign.characterCardId))
        .limit(1);
      if (!activeCharacterRow) {
        return reply.status(409).send({
          code: "campaign_character_missing",
          error: "Selected campaign character card could not be found."
        });
      }
      const [campaignPersonaRow] =
        campaign.personaId == null
          ? []
          : await db
              .select({
                id: personaProfiles.id,
                name: personaProfiles.name,
                personality: personaProfiles.personality,
                description: personaProfiles.description,
                scenario: personaProfiles.scenario,
                backstory: personaProfiles.backstory,
                classId: personaProfiles.classId
              })
              .from(personaProfiles)
              .where(eq(personaProfiles.id, campaign.personaId))
              .limit(1);
      const personaIdentityName = campaignPersonaRow?.name ?? player.name;
      const personaIdentityClassId = campaignPersonaRow?.classId ?? player.classId;
      const personaIdentityClassName =
        campaignPersonaRow?.classId && campaignPersonaRow.classId !== player.classId
          ? campaignPersonaRow.classId
          : classTemplate.name;

      const routeResult = await routeTurn({
        intent: {
          ...intent,
          inputMode
        },
        addresseeCandidates: [
          ...(activeCharacterRow
            ? [{ id: activeCharacterRow.id, name: activeCharacterRow.name, type: "active-character" as const }]
            : []),
          ...companions.map((companion) => ({
            id: companion.npcTemplateId,
            name: companion.name,
            type: "companion" as const
          }))
        ]
      });

      const speakerDecision = chooseSpeaker({
        routeResult,
        activeCharacter: activeCharacterRow
          ? {
              id: activeCharacterRow.id,
              name: activeCharacterRow.name
            }
          : null,
        companions: companions.map((companion) => ({
          speakerId: companion.npcTemplateId,
          npcTemplateId: companion.npcTemplateId,
          name: companion.name,
          isActive: companion.isActive
        }))
      });
      const locationActionContext = {
        isSafe: location.isSafe,
        restEligible: location.restEligible,
        craftingStations: parseCraftingStationsJson(location.craftingStations)
      };
      const primaryCompanionName = companions[0]?.name ?? null;

      if (player.hpCurrent <= 0) {
        await db
          .update(playerState)
          .set({ hpCurrent: 0 })
          .where(eq(playerState.campaignId, id));
        await writeTurnTranscript({
          campaignId: id,
          turnNumber: null,
          actionType: intent.actionType,
          inputMode,
          routeResult,
          userContent: intent.rawText,
          responseContent: `${player.name} has fallen.`,
          responseRole: "narrator",
          responseSpeakerId: null,
          memoryTrace: {
            essentialsCount: 0,
            triggeredLoreIds: [],
            canonSliceIds: [],
            rollingSummaryTurn: rollingSummaryRow?.basedOnTurnNumber ?? null
          }
        });
        return reply.status(200).send({
          ...deathResponse(player.name),
          routeResult,
          inputMode
        });
      }

      const nextTurnNumber = (lastTurn?.turnNumber ?? 0) + 1;

      if (routeResult.resolvedMode === "conversation") {
        const memoryContext = buildMemoryContext({
          locationId: scene.locationId,
          locationName: location.name,
          playerName: personaIdentityName,
          playerClassId: personaIdentityClassId,
          playerClassName: personaIdentityClassName,
          playerClassIsSupport: classTemplate.isSupport,
          activeCharacterName: activeCharacterRow?.name,
          activeCharacterClassId: activeCharacterRow?.classId,
          companions: companions.map((companion) => ({
            name: companion.name,
            relationshipValue: companion.relationshipValue,
            isActive: companion.isActive
          })),
          rollingSummary: rollingSummaryRow?.summaryText ?? null,
          includeSageHooks: true
        });

        const narrationRequest = narrationRequestSchema.parse({
          resolvedResult: toBaseResolvedResult(),
          sceneContext: {
            locationId: scene.locationId,
            activeEnemies,
            companionsPresent: companions.map((companion) => ({
              id: companion.id,
              npcTemplateId: companion.npcTemplateId,
              name: companion.name,
              personality: companion.personality,
              class: companion.className,
              relationshipValue: companion.relationshipValue,
              hpCurrent: companion.hpCurrent,
              hpMax: companion.hpMax,
              isActive: companion.isActive
            }))
          },
          recentHistory: recentTurns
            .slice()
            .reverse()
            .map((turn) => `Turn ${turn.turnNumber}: ${turn.playerInput}\n${turn.narration}`),
          personaProfile: campaignPersonaRow
            ? {
                id: campaignPersonaRow.id,
                name: campaignPersonaRow.name,
                personality: campaignPersonaRow.personality,
                description: campaignPersonaRow.description,
                scenario: campaignPersonaRow.scenario,
                backstory: campaignPersonaRow.backstory,
                classId: campaignPersonaRow.classId
              }
            : undefined,
          activeCharacterCard: activeCharacterRow
            ? {
                id: activeCharacterRow.id,
                name: activeCharacterRow.name,
                personality: activeCharacterRow.personality,
                description: activeCharacterRow.description,
                scenario: activeCharacterRow.scenario,
                backstory: activeCharacterRow.backstory,
                classId: activeCharacterRow.classId,
                first_message: activeCharacterRow.first_message,
                example_messages: activeCharacterRow.example_messages ?? ""
              }
            : undefined,
          companionCards: companions.map((companion) => ({
            id: companion.npcTemplateId,
            name: companion.name,
            personality: companion.personality,
            class: companion.className
          })),
          replyMode:
            speakerDecision.responseRole === "char" ? "char-primary" : "narrator-primary",
          playerUtterance: intent.rawText ?? "",
          resolvedMode: "conversation",
          inputMode,
          memoryContext: {
            essentials: memoryContext.essentials,
            triggeredLore: memoryContext.triggeredLore,
            rollingSummary: memoryContext.rollingSummary,
            canonSlices: memoryContext.canonSlices.map((slice) => ({
              id: slice.id,
              title: slice.title,
              content: slice.content
            }))
          }
        });

        const streamedNarration = await streamNarrationForTurn({
          narrationRequest,
          replyRole: speakerDecision.responseRole,
          replySpeakerId: speakerDecision.responseSpeakerId
        });
        const narration = finalizeStreamNarration(
          streamedNarration.narration,
          streamedNarration.aborted
        );

        await db.insert(turnHistory).values({
          id: crypto.randomUUID(),
          campaignId: id,
          turnNumber: nextTurnNumber,
          playerInput: intent.rawText ?? "Conversation",
          narration,
          resolvedResultJson: JSON.stringify(toBaseResolvedResult())
        });

        await upsertRollingSummary({
          campaignId: id,
          turnNumber: nextTurnNumber,
          playerInput: intent.rawText ?? "Conversation",
          responseContent: narration,
          existingSummary: rollingSummaryRow?.summaryText ?? null
        });

        await writeTurnTranscript({
          campaignId: id,
          turnNumber: nextTurnNumber,
          actionType: intent.actionType,
          inputMode,
          routeResult,
          userContent: intent.rawText,
          responseContent: narration,
          responseRole: speakerDecision.responseRole,
          responseSpeakerId: speakerDecision.responseSpeakerId,
          memoryTrace: {
            ...memoryContext.trace,
            rollingSummaryTurn: rollingSummaryRow?.basedOnTurnNumber ?? null
          }
        });
        const conversationActionState = buildActionStateForScene({
          scene,
          location: locationActionContext,
          routeResolvedMode: "conversation",
          actionType: intent.actionType,
          companionNameInScene: primaryCompanionName
        });
        await db
          .update(sceneState)
          .set({
            phase: conversationActionState.phase,
            availableActionsJson: serializeAvailableActions(
              conversationActionState.availableActions
            ),
            talkActionLabel: conversationActionState.talkActionLabel
          })
          .where(eq(sceneState.campaignId, id));

        return finalizeTurnResponse({
          resolvedResult: toBaseResolvedResult(),
          narration,
          replyRole: speakerDecision.responseRole,
          replySpeakerId: speakerDecision.responseSpeakerId,
          routeResult,
          inputMode
        });
      }

      const unlockedSkillState = unlockedSkillRows.map((entry) => ({
        ...entry,
        cooldownRemaining: Math.max(0, entry.cooldownRemaining - 1)
      }));
      await Promise.all(
        unlockedSkillRows
          .filter((entry) => entry.cooldownRemaining > 0)
          .map((entry) =>
            db
              .update(unlockedSkills)
              .set({ cooldownRemaining: Math.max(0, entry.cooldownRemaining - 1) })
              .where(eq(unlockedSkills.id, entry.id))
          )
      );

      let effectiveIntent = {
        ...intent,
        inputMode
      };
      if (
        routeResult.mechanicalIntentHint &&
        intent.source === "freeform-ai" &&
        effectiveIntent.actionType === "inspect"
      ) {
        const hintedCandidate = {
          ...effectiveIntent,
          actionType: routeResult.mechanicalIntentHint
        };
        const parsedHinted = playerIntentSchema.safeParse(hintedCandidate);
        if (parsedHinted.success) effectiveIntent = { ...parsedHinted.data, inputMode };
      }

      if (intent.source === "freeform-ai" && intent.rawText?.trim()) {
        const freeformNearbyEntities = scene.inCombat
          ? activeEnemies.map((enemy) => ({
              id: enemy.instanceId,
              name: enemy.name
            }))
          : [
              ...companions.map((companion) => ({
                id: companion.npcTemplateId,
                name: companion.name
              })),
              ...npcCombatRows.map((npc) => ({
                id: npc.id,
                name: npc.name
              })),
              ...(() => {
                const pool =
                  habitatMonsterIds.length > 0
                    ? habitatMonsterIds
                    : (locationEnemyPools[scene.locationId] ?? []);
                return pool
                  .map((monsterId) => monsterCombatRows.find((monster) => monster.id === monsterId))
                  .filter((monster): monster is CombatBootstrapMonsterRow => Boolean(monster))
                  .map((monster) => ({
                    id: monster.id,
                    name: monster.name
                  }));
              })()
            ];
        const extracted = await extractIntentFromFreeform({
          rawText: intent.rawText,
          nearbyEntities: freeformNearbyEntities,
          inventoryItems: inventory.map((item) => ({
            id: item.itemTemplateId,
            name: item.name
          })),
          locations: locationRows
        });

        if (extracted && extracted.actionType !== "unknown" && extracted.confidence !== "low") {
          const candidate = {
            ...effectiveIntent,
            actionType: extracted.actionType as typeof effectiveIntent.actionType,
            targetId: extracted.targetId ?? null,
            itemId: extracted.itemId ?? null
          };
          const parsedCandidate = playerIntentSchema.safeParse(candidate);
          if (parsedCandidate.success) {
            effectiveIntent = { ...parsedCandidate.data, inputMode };
          }
        }
      }

      if (effectiveIntent.actionType === "travel") {
        const canonicalTravelTargetId = resolveCanonicalTravelTargetId({
          targetId: effectiveIntent.targetId,
          rawText: effectiveIntent.rawText ?? intent.rawText ?? null,
          locationRows
        });

        if (!canonicalTravelTargetId) {
          const rejectionNarration = "You pause, unable to place that destination on your route.";
          const unresolvedTravelResult: ResolvedResult = {
            success: false,
            rejectionReason: rejectionNarration,
            changes: [],
            rollDetails: null
          };

          await writeTurnTranscript({
            campaignId: id,
            turnNumber: nextTurnNumber,
            actionType: effectiveIntent.actionType,
            inputMode,
            routeResult,
            userContent: intent.rawText ?? effectiveIntent.rawText,
            responseContent: rejectionNarration,
            responseRole: "narrator",
            responseSpeakerId: null,
            memoryTrace: {
              essentialsCount: 0,
              triggeredLoreIds: [],
              canonSliceIds: [],
              rollingSummaryTurn: rollingSummaryRow?.basedOnTurnNumber ?? null
            }
          });

          return reply.status(200).send({
            resolvedResult: unresolvedTravelResult,
            narration: rejectionNarration,
            routeResult,
            inputMode
          });
        }

        effectiveIntent = {
          ...effectiveIntent,
          targetId: canonicalTravelTargetId
        };
      }
      const attackBootstrap = bootstrapAttackCombat({
        intent: effectiveIntent,
        scene,
        monsters: monsterCombatRows,
        npcs: npcCombatRows,
        fallbackMonsterIds: habitatMonsterIds.length > 0 ? habitatMonsterIds : undefined,
        companions: companions.map((companion) => ({
          id: companion.id,
          npcTemplateId: companion.npcTemplateId,
          name: companion.name,
          hpCurrent: companion.hpCurrent,
          hpMax: companion.hpMax,
          ac: companion.ac,
          classAttackBonus: companion.classAttackBonus,
          classId: companion.classId
        }))
      });
      const sceneForResolution = {
        ...scene,
        inCombat: attackBootstrap.scene.inCombat,
        activeEnemiesJson: attackBootstrap.scene.activeEnemiesJson
      };
      if (effectiveIntent.actionType === "attack") {
        effectiveIntent = {
          ...effectiveIntent,
          targetId: attackBootstrap.targetId
        };
      }

      const resolution = resolve(effectiveIntent, {
        campaignId: id,
        turnNumber: nextTurnNumber,
        intent: effectiveIntent,
        player,
        classTemplate,
        scene: sceneForResolution,
        location: {
          ...location,
          restEligible: location.restEligible,
          craftingStations: locationActionContext.craftingStations
        },
        knownLocationIds: locationRows.map((locationRow) => locationRow.id),
        inventory,
        activeQuests,
        unlockedSkills: unlockedSkillState,
        recipes: recipes.map((row) => ({
          ...row,
          outputItemName: row.outputItemName ?? row.outputItemTemplateId
        })),
        companions: companions.map((companion) => ({
          id: companion.id,
          npcTemplateId: companion.npcTemplateId,
          name: companion.name,
          personality: companion.personality,
          classId: companion.classId,
          className: companion.className,
          isSupport: companion.classIsSupport,
          attackBonus: companion.classAttackBonus,
          hpCurrent: companion.hpCurrent,
          hpMax: companion.hpMax,
          relationshipValue: companion.relationshipValue,
          isActive: companion.isActive,
          ac: companion.ac,
          damageBase: companion.classId === "rogue" ? 5 : 0
        }))
      });
      const resolvedLocationRecord =
        locationById.get(resolution.updatedScene.locationId) ?? location;
      const resolvedActionState = buildActionStateForScene({
        scene: {
          inCombat: resolution.updatedScene.inCombat,
          activeEnemiesJson: resolution.updatedScene.activeEnemiesJson
        },
        location: {
          isSafe: resolvedLocationRecord.isSafe,
          restEligible: resolvedLocationRecord.restEligible,
          craftingStations: parseCraftingStationsJson(resolvedLocationRecord.craftingStations)
        },
        routeResolvedMode: routeResult.resolvedMode,
        actionType: effectiveIntent.actionType,
        restSucceeded:
          effectiveIntent.actionType === "rest" && resolution.resolvedResult.success,
        companionNameInScene:
          resolution.updatedCompanions.find((companion) => companion.isActive)?.name ?? null
      });

      await persistResolution(db, id, resolution, {
        phase: resolvedActionState.phase,
        availableActionsJson: serializeAvailableActions(resolvedActionState.availableActions),
        talkActionLabel: resolvedActionState.talkActionLabel
      });

      const isSilentInventoryAction =
        effectiveIntent.actionType === "equip" || effectiveIntent.actionType === "use-item";
      if (isSilentInventoryAction) {
        await writeTurnTranscript({
          campaignId: id,
          turnNumber: nextTurnNumber,
          actionType: effectiveIntent.actionType,
          inputMode,
          routeResult,
          userContent: intent.rawText ?? effectiveIntent.rawText,
          responseContent: bridgeNarration({
            actionType: effectiveIntent.actionType,
            success: resolution.resolvedResult.success,
            rejectionReason: resolution.resolvedResult.rejectionReason
          }),
          responseRole: "narrator",
          responseSpeakerId: null,
          memoryTrace: {
            essentialsCount: 0,
            triggeredLoreIds: [],
            canonSliceIds: [],
            rollingSummaryTurn: rollingSummaryRow?.basedOnTurnNumber ?? null
          }
        });
        return reply.status(200).send({
          resolvedResult: resolution.resolvedResult,
          narration: "",
          routeResult,
          inputMode
        });
      }

      const deathEntry = resolution.resolvedResult.changes.find((change) => change.type === "death");
      if (deathEntry) {
        const playerName =
          typeof deathEntry.playerName === "string" && deathEntry.playerName.trim().length > 0
            ? deathEntry.playerName
            : player.name;
        const deathNarration = `${playerName} has fallen.`;
        await writeTurnTranscript({
          campaignId: id,
          turnNumber: nextTurnNumber,
          actionType: effectiveIntent.actionType,
          inputMode,
          routeResult,
          userContent: intent.rawText ?? effectiveIntent.rawText,
          responseContent: deathNarration,
          responseRole: "narrator",
          responseSpeakerId: null,
          memoryTrace: {
            essentialsCount: 0,
            triggeredLoreIds: [],
            canonSliceIds: [],
            rollingSummaryTurn: rollingSummaryRow?.basedOnTurnNumber ?? null
          }
        });
        await db
          .update(playerState)
          .set({ hpCurrent: 0 })
          .where(eq(playerState.campaignId, id));

        return reply.status(200).send({
          ...deathResponse(playerName),
          routeResult,
          inputMode
        });
      }

      const craftChange = resolution.resolvedResult.changes.find((change) => change.type === "craft");
      const craftedRecipe =
        effectiveIntent.actionType === "craft" && craftChange
          ? recipes.find((recipe) => recipe.id === String(craftChange.recipeId))
          : undefined;
      const dokyeomActive = resolution.updatedCompanions.some(
        (companion) => companion.isActive && companion.npcTemplateId === "dokyeom"
      );

      const memoryContext = buildMemoryContext({
        locationId: resolution.updatedScene.locationId,
        locationName: location.name,
        playerName: personaIdentityName,
        playerClassId: personaIdentityClassId,
        playerClassName: personaIdentityClassName,
        playerClassIsSupport: classTemplate.isSupport,
        activeCharacterName: activeCharacterRow?.name,
        activeCharacterClassId: activeCharacterRow?.classId,
        companions: resolution.updatedCompanions.map((companion) => ({
          name: companion.name,
          relationshipValue: companion.relationshipValue,
          isActive: companion.isActive
        })),
        rollingSummary: rollingSummaryRow?.summaryText ?? null,
        includeSageHooks: true
      });

      const narrationRequest = narrationRequestSchema.parse({
        resolvedResult: resolution.resolvedResult,
        sceneContext: {
          locationId: resolution.updatedScene.locationId,
          activeEnemies: JSON.parse(resolution.updatedScene.activeEnemiesJson),
          companionsPresent: resolution.updatedCompanions
            .filter((companion) => companion.isActive)
            .map((companion) => ({
              id: companion.id,
              npcTemplateId: companion.npcTemplateId,
              name: companion.name,
              personality: companion.personality,
              class: companion.className,
              relationshipValue: companion.relationshipValue,
              hpCurrent: companion.hpCurrent,
              hpMax: companion.hpMax,
              isActive: companion.isActive
            })),
          craftingContext:
            effectiveIntent.actionType === "craft" && craftedRecipe
              ? {
                  recipeName: craftedRecipe.name,
                  recipeDescription: craftedRecipe.description,
                  station: craftedRecipe.station,
                  outputItemName: craftedRecipe.outputItemName ?? craftedRecipe.outputItemTemplateId,
                  companionNote: dokyeomActive
                    ? "Dokyeom is active and may be referenced naturally as the Blacksmith companion."
                    : "Dokyeom is not currently active."
                }
              : undefined
        },
        recentHistory: recentTurns
          .slice()
          .reverse()
          .map((turn) => `Turn ${turn.turnNumber}: ${turn.playerInput}\n${turn.narration}`),
        personaProfile: campaignPersonaRow
          ? {
              id: campaignPersonaRow.id,
              name: campaignPersonaRow.name,
              personality: campaignPersonaRow.personality,
              description: campaignPersonaRow.description,
              scenario: campaignPersonaRow.scenario,
              backstory: campaignPersonaRow.backstory,
              classId: campaignPersonaRow.classId
            }
          : undefined,
        activeCharacterCard: activeCharacterRow
          ? {
              id: activeCharacterRow.id,
              name: activeCharacterRow.name,
              personality: activeCharacterRow.personality,
              description: activeCharacterRow.description,
              scenario: activeCharacterRow.scenario,
              backstory: activeCharacterRow.backstory,
              classId: activeCharacterRow.classId,
              first_message: activeCharacterRow.first_message,
              example_messages: activeCharacterRow.example_messages ?? ""
            }
          : undefined,
        replyMode: speakerDecision.responseRole === "char" ? "char-primary" : "narrator-primary",
        companionCards: resolution.updatedCompanions
          .filter((companion) => companion.isActive)
          .map((companion) => ({
            id: companion.id,
            name: companion.name,
            personality: companion.personality,
            class: companion.className
          })),
        playerUtterance: intent.rawText ?? "",
        resolvedMode: routeResult.resolvedMode,
        inputMode,
        memoryContext: {
          essentials: memoryContext.essentials,
          triggeredLore: memoryContext.triggeredLore,
          rollingSummary: memoryContext.rollingSummary,
          canonSlices: memoryContext.canonSlices.map((slice) => ({
            id: slice.id,
            title: slice.title,
            content: slice.content
          }))
        }
      });

      const streamedNarration = await streamNarrationForTurn({
        narrationRequest,
        replyRole: speakerDecision.responseRole,
        replySpeakerId: speakerDecision.responseSpeakerId
      });
      const narration = finalizeStreamNarration(
        streamedNarration.narration,
        streamedNarration.aborted
      );

      await db.insert(turnHistory).values({
        id: crypto.randomUUID(),
        campaignId: id,
        turnNumber: nextTurnNumber,
        playerInput: intent.rawText ?? effectiveIntent.actionType,
        narration,
        resolvedResultJson: JSON.stringify(resolution.resolvedResult)
      });

      await upsertRollingSummary({
        campaignId: id,
        turnNumber: nextTurnNumber,
        playerInput: intent.rawText ?? effectiveIntent.actionType,
        responseContent: narration,
        existingSummary: rollingSummaryRow?.summaryText ?? null
      });

      await writeTurnTranscript({
        campaignId: id,
        turnNumber: nextTurnNumber,
        actionType: effectiveIntent.actionType,
        inputMode,
        routeResult,
        userContent: intent.rawText ?? effectiveIntent.rawText,
        responseContent: narration,
        responseRole: speakerDecision.responseRole,
        responseSpeakerId: speakerDecision.responseSpeakerId,
        memoryTrace: {
          ...memoryContext.trace,
          rollingSummaryTurn: rollingSummaryRow?.basedOnTurnNumber ?? null
        }
      });

      return finalizeTurnResponse({
        resolvedResult: resolution.resolvedResult,
        narration,
        replyRole: speakerDecision.responseRole,
        replySpeakerId: speakerDecision.responseSpeakerId,
        routeResult,
        inputMode
      });
    } catch (error) {
      request.log.error(error);
      if (streamStarted) {
        writeNarrationSse(reply, "error", { error: "Failed to process turn." });
        closeNarrationSse(reply);
        return;
      }
      return reply.status(500).send({ error: "Failed to process turn." });
    }
  });
};
