import { and, desc, eq, sql } from "drizzle-orm";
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
  campaignActiveCharacter,
  campaignMemorySummary,
  campaigns,
  characterCards,
  chatMessages,
  classTemplates,
  companionState,
  inventoryItems,
  itemTemplates,
  locations,
  npcTemplates,
  playerState,
  questProgress,
  questTemplates,
  recipeTemplates,
  skillTemplates,
  sceneState,
  turnHistory,
  unlockedSkills
} from "../db/schema.js";
import { narrateStream } from "../llm/narrate.js";
import { persistResolution, resolve } from "../engine/resolve.js";
import { routeTurn } from "../llm/turnRouter.js";
import { chooseSpeaker } from "../llm/speakerGovernance.js";
import { buildMemoryContext, rollSummaryText } from "../llm/memoryStack.js";
import { buildTurnMetadata, stringifyMetadata } from "../llm/chatMetadata.js";
import { finalizeLatestWriterVariantGroup } from "../llm/writerVariants.js";

const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";

type ExtractionOutput = {
  actionType: string;
  targetId?: string;
  itemId?: string;
  confidence?: "high" | "medium" | "low";
};

type LocationReference = {
  id: string;
  name: string;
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
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return null;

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

  const response = await fetch(DEEPSEEK_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: "deepseek-chat",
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
        .select({ id: campaigns.id, name: campaigns.name })
        .from(campaigns)
        .where(eq(campaigns.id, id))
        .limit(1);

      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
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

      const [location] = await db
        .select()
        .from(locations)
        .where(eq(locations.id, scene.locationId))
        .limit(1);

      if (!classTemplate || !location) {
        return reply.status(404).send({ error: "Class or location data missing." });
      }

      const locationRows = await db
        .select({
          id: locations.id,
          name: locations.name
        })
        .from(locations);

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

      const activeQuests = await db
        .select({
          id: questProgress.id,
          campaignId: questProgress.campaignId,
          questTemplateId: questProgress.questTemplateId,
          status: questProgress.status,
          progressJson: questProgress.progressJson,
          questType: questTemplates.questType,
          objectiveJson: questTemplates.objectiveJson,
          xpReward: questTemplates.xpReward
        })
        .from(questProgress)
        .innerJoin(questTemplates, eq(questProgress.questTemplateId, questTemplates.id))
        .where(and(eq(questProgress.campaignId, id), eq(questProgress.status, "active")));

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
          id: companionState.id,
          npcTemplateId: companionState.npcTemplateId,
          name: npcTemplates.name,
          personality: npcTemplates.personality,
          className: classTemplates.name,
          classId: classTemplates.id,
          classIsSupport: classTemplates.isSupport,
          classAttackBonus: classTemplates.attackBonus,
          hpCurrent: companionState.hpCurrent,
          hpMax: companionState.hpMax,
          relationshipValue: companionState.relationshipValue,
          isActive: companionState.isActive,
          ac: npcTemplates.ac
        })
        .from(companionState)
        .innerJoin(npcTemplates, eq(companionState.npcTemplateId, npcTemplates.id))
        .innerJoin(classTemplates, eq(npcTemplates.classId, classTemplates.id))
        .where(and(eq(companionState.campaignId, id), eq(companionState.isActive, true)));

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
        .from(campaignActiveCharacter)
        .innerJoin(characterCards, eq(campaignActiveCharacter.characterCardId, characterCards.id))
        .where(eq(campaignActiveCharacter.campaignId, id))
        .limit(1);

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
          playerName: player.name,
          playerClassId: player.classId,
          playerClassName: classTemplate.name,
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
          playerCard: {
            name: player.name,
            class: classTemplate.name,
            personality: player.personality
          },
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
        const extracted = await extractIntentFromFreeform({
          rawText: intent.rawText,
          nearbyEntities:
            scene.inCombat
              ? activeEnemies.map((enemy) => ({
                  id: enemy.instanceId,
                  name: enemy.name
                }))
              : [],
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

      const resolution = resolve(effectiveIntent, {
        campaignId: id,
        turnNumber: nextTurnNumber,
        intent: effectiveIntent,
        player,
        classTemplate,
        scene,
        location: {
          ...location,
          craftingStations: (() => {
            try {
              return JSON.parse(location.craftingStations ?? "[]") as string[];
            } catch {
              return [];
            }
          })()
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

      await persistResolution(db, id, resolution);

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
        playerName: resolution.updatedPlayer.name,
        playerClassId: player.classId,
        playerClassName: classTemplate.name,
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
        playerCard: {
          name: resolution.updatedPlayer.name,
          class: classTemplate.name,
          personality: resolution.updatedPlayer.personality
        },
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
