import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import {
  narrationRequestSchema,
  campaignIdParamSchema,
  playerIntentSchema
} from "@ellinia/shared";
import { db } from "../db/client.js";
import {
  campaigns,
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
import { narrate } from "../llm/narrate.js";
import { persistResolution, resolve } from "../engine/resolve.js";

const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";

type ExtractionOutput = {
  actionType: string;
  targetId?: string;
  itemId?: string;
  confidence?: "high" | "medium" | "low";
};

function deathResponse(playerName: string) {
  return {
    success: false,
    rejectionReason: "death",
    narration: `${playerName} has fallen.`
  } as const;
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
}`;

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

      if (player.hpCurrent <= 0) {
        await db
          .update(playerState)
          .set({ hpCurrent: 0 })
          .where(eq(playerState.campaignId, id));
        return reply.status(200).send(deathResponse(player.name));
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

      const activeEnemies = (() => {
        try {
          const parsed = JSON.parse(scene.activeEnemiesJson) as Array<{
            instanceId: string;
            name: string;
          }>;
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })();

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

      const nextTurnNumber = (lastTurn?.turnNumber ?? 0) + 1;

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

      let effectiveIntent = intent;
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
          }))
        });

        if (extracted && extracted.actionType !== "unknown" && extracted.confidence !== "low") {
          const candidate = {
            ...intent,
            actionType: extracted.actionType as typeof intent.actionType,
            targetId: extracted.targetId ?? null,
            itemId: extracted.itemId ?? null
          };
          const parsedCandidate = playerIntentSchema.safeParse(candidate);
          if (parsedCandidate.success) {
            effectiveIntent = parsedCandidate.data;
          }
        }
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
        return reply.status(200).send({
          resolvedResult: resolution.resolvedResult,
          narration: ""
        });
      }

      const deathEntry = resolution.resolvedResult.changes.find(
        (change) => change.type === "death"
      );
      if (deathEntry) {
        const playerName =
          typeof deathEntry.playerName === "string" && deathEntry.playerName.trim().length > 0
            ? deathEntry.playerName
            : player.name;
        await db
          .update(playerState)
          .set({ hpCurrent: 0 })
          .where(eq(playerState.campaignId, id));

        return reply.status(200).send(deathResponse(playerName));
      }

      const craftChange = resolution.resolvedResult.changes.find(
        (change) => change.type === "craft"
      );
      const craftedRecipe =
        effectiveIntent.actionType === "craft" && craftChange
          ? recipes.find((recipe) => recipe.id === String(craftChange.recipeId))
          : undefined;
      const dokyeomActive = resolution.updatedCompanions.some(
        (companion) => companion.isActive && companion.npcTemplateId === "dokyeom"
      );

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
        companionCards: resolution.updatedCompanions
          .filter((companion) => companion.isActive)
          .map((companion) => ({
          id: companion.id,
          name: companion.name,
          personality: companion.personality,
          class: companion.className
          }))
      });

      const narration = await narrate(narrationRequest);

      await db.insert(turnHistory).values({
        id: crypto.randomUUID(),
        campaignId: id,
        turnNumber: nextTurnNumber,
        playerInput: intent.rawText ?? effectiveIntent.actionType,
        narration,
        resolvedResultJson: JSON.stringify(resolution.resolvedResult)
      });

      return reply.status(200).send({
        resolvedResult: resolution.resolvedResult,
        narration
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to process turn." });
    }
  });
};
