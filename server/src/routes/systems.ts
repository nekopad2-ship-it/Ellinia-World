import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { campaignIdParamSchema } from "@ellinia/shared";
import { db } from "../db/client.js";
import {
  campaignCompanionStates,
  campaignMemorySummary,
  campaigns,
  chatMessages,
  inventoryItems,
  itemTemplates,
  locations,
  npcTemplates,
  playerState,
  sceneState,
  turnHistory
} from "../db/schema.js";
import { stringifyMetadata } from "../llm/chatMetadata.js";
import { rollSummaryText } from "../llm/memoryStack.js";
import { finalizeLatestWriterVariantGroup } from "../llm/writerVariants.js";

const greatSageBodySchema = z.object({
  query: z.string().trim().min(1).max(300).optional()
});

const threadSightBodySchema = z.object({
  targetType: z.enum(["enemy", "item", "location", "companion"]),
  targetId: z.string().trim().min(1).optional()
});

function parseActiveEnemies(activeEnemiesJson: string) {
  try {
    const parsed = JSON.parse(activeEnemiesJson) as Array<{
      instanceId: string;
      templateId: string;
      name: string;
      hp_current: number;
      hp_max: number;
      ac: number;
      attack_bonus: number;
    }>;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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

export const systemsRoute: FastifyPluginAsync = async (app) => {
  app.post("/campaigns/:id/great-sage", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = greatSageBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;
    const query = bodyResult.data.query ?? "Assess current situation.";

    try {
      const [[campaign], [player], [scene], [lastTurn], [rollingSummaryRow]] = await Promise.all([
        db.select({ id: campaigns.id }).from(campaigns).where(eq(campaigns.id, campaignId)).limit(1),
        db.select().from(playerState).where(eq(playerState.campaignId, campaignId)).limit(1),
        db.select().from(sceneState).where(eq(sceneState.campaignId, campaignId)).limit(1),
        db
          .select({ turnNumber: turnHistory.turnNumber })
          .from(turnHistory)
          .where(eq(turnHistory.campaignId, campaignId))
          .orderBy(desc(turnHistory.turnNumber))
          .limit(1),
        db
          .select({
            summaryText: campaignMemorySummary.summaryText
          })
          .from(campaignMemorySummary)
          .where(eq(campaignMemorySummary.campaignId, campaignId))
          .limit(1)
      ]);

      if (!campaign || !player || !scene) {
        return reply.status(404).send({ error: "Campaign runtime state not found." });
      }

      const enemies = parseActiveEnemies(scene.activeEnemiesJson);
      const [companionCountRow] = await db
        .select({ count: sql<number>`count(*)` })
        .from(campaignCompanionStates)
        .where(
          and(
            eq(campaignCompanionStates.campaignId, campaignId),
            eq(campaignCompanionStates.isActive, true)
          )
        );

      const advisoryLines = [
        `Great Sage: Query acknowledged - ${query}`,
        `Current location vector: ${scene.locationId}.`,
        `Hostile signatures: ${enemies.length}.`,
        `Vital stability: ${player.hpCurrent}/${player.hpMax}.`,
        `Active companions: ${companionCountRow?.count ?? 0}.`,
        scene.inCombat
          ? "Recommendation: stabilize formation first, then exploit weakest hostile thread."
          : "Recommendation: secure intent and social footing before escalating risk."
      ];

      const responseContent = advisoryLines.join(" ");
      const nextTurnNumber = (lastTurn?.turnNumber ?? 0) + 1;
      const now = Date.now();

      await db.insert(turnHistory).values({
        id: crypto.randomUUID(),
        campaignId,
        turnNumber: nextTurnNumber,
        playerInput: `Great Sage: ${query}`,
        narration: responseContent,
        resolvedResultJson: JSON.stringify({
          success: true,
          rejectionReason: null,
          changes: [
            {
              type: "status",
              target: "great-sage",
              query
            }
          ],
          rollDetails: null
        })
      });

      await upsertRollingSummary({
        campaignId,
        turnNumber: nextTurnNumber,
        playerInput: `Great Sage: ${query}`,
        responseContent,
        existingSummary: rollingSummaryRow?.summaryText ?? null
      });

      await finalizeLatestWriterVariantGroup(campaignId);
      await db.insert(chatMessages).values({
        id: crypto.randomUUID(),
        campaignId,
        turnNumber: nextTurnNumber,
        role: "user",
        speakerId: null,
        content: `Great Sage: ${query}`,
        metadataJson: stringifyMetadata({
          source: "great-sage",
          actionType: "call-for-help"
        }),
        createdAt: new Date(now).toISOString()
      });
      await db.insert(chatMessages).values({
        id: crypto.randomUUID(),
        campaignId,
        turnNumber: nextTurnNumber,
        role: "great-sage",
        speakerId: null,
        content: responseContent,
        metadataJson: stringifyMetadata({
          source: "great-sage",
          actionType: "call-for-help",
          responseRole: "great-sage"
        }),
        createdAt: new Date(now + 1).toISOString()
      });

      return reply.status(200).send({
        message: responseContent,
        role: "great-sage"
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to execute Great Sage." });
    }
  });

  app.post("/campaigns/:id/thread-sight", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = threadSightBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;
    const { targetType, targetId } = bodyResult.data;

    try {
      const [[scene], [lastTurn], [rollingSummaryRow]] = await Promise.all([
        db.select().from(sceneState).where(eq(sceneState.campaignId, campaignId)).limit(1),
        db
          .select({ turnNumber: turnHistory.turnNumber })
          .from(turnHistory)
          .where(eq(turnHistory.campaignId, campaignId))
          .orderBy(desc(turnHistory.turnNumber))
          .limit(1),
        db
          .select({
            summaryText: campaignMemorySummary.summaryText
          })
          .from(campaignMemorySummary)
          .where(eq(campaignMemorySummary.campaignId, campaignId))
          .limit(1)
      ]);

      if (!scene) {
        return reply.status(404).send({ error: "Scene not found." });
      }

      let analysisTitle = "Thread Sight Analysis";
      const lines: string[] = [];
      const detail: Record<string, unknown> = {
        targetType
      };

      if (targetType === "enemy") {
        const enemies = parseActiveEnemies(scene.activeEnemiesJson);
        const enemy = targetId ? enemies.find((entry) => entry.instanceId === targetId) : enemies[0];
        if (!enemy) {
          return reply.status(400).send({ error: "No valid enemy target for Thread Sight." });
        }
        analysisTitle = `Thread Sight: ${enemy.name}`;
        lines.push(`Threat thread integrity: ${enemy.hp_current}/${enemy.hp_max}`);
        lines.push(`Armor pressure threshold: ${enemy.ac}`);
        lines.push(`Attack pressure index: +${enemy.attack_bonus}`);
        lines.push("Authored guidance: pressure this target when formation control is stable.");
        detail.targetId = enemy.instanceId;
      }

      if (targetType === "item") {
        const rows = await db
          .select({
            inventoryId: inventoryItems.id,
            itemTemplateId: inventoryItems.itemTemplateId,
            quantity: inventoryItems.quantity,
            name: itemTemplates.name,
            description: itemTemplates.description,
            itemType: itemTemplates.itemType,
            value: itemTemplates.value
          })
          .from(inventoryItems)
          .innerJoin(itemTemplates, eq(inventoryItems.itemTemplateId, itemTemplates.id))
          .where(eq(inventoryItems.campaignId, campaignId));
        const item = targetId
          ? rows.find((entry) => entry.inventoryId === targetId || entry.itemTemplateId === targetId)
          : rows[0];
        if (!item) {
          return reply.status(400).send({ error: "No valid item target for Thread Sight." });
        }
        analysisTitle = `Thread Sight: ${item.name}`;
        lines.push(`Type: ${item.itemType}`);
        lines.push(`Held quantity: ${item.quantity}`);
        lines.push(`Market value marker: ${item.value}`);
        lines.push(item.description);
        detail.targetId = item.inventoryId;
      }

      if (targetType === "location") {
        const lookupLocationId = targetId ?? scene.locationId;
        const [location] = await db
          .select({ id: locations.id, name: locations.name, description: locations.description })
          .from(locations)
          .where(eq(locations.id, lookupLocationId))
          .limit(1);
        if (!location) {
          return reply.status(400).send({ error: "No valid location target for Thread Sight." });
        }
        analysisTitle = `Thread Sight: ${location.name}`;
        lines.push(location.description);
        lines.push("Authored terrain note: social pressure and combat risk vary by district context.");
        detail.targetId = location.id;
      }

      if (targetType === "companion") {
        const rows = await db
          .select({
            stateId: campaignCompanionStates.id,
            npcTemplateId: campaignCompanionStates.npcTemplateId,
            relationshipValue: campaignCompanionStates.relationshipValue,
            hpCurrent: campaignCompanionStates.hpCurrent,
            hpMax: campaignCompanionStates.hpMax,
            name: npcTemplates.name,
            personality: npcTemplates.personality
          })
          .from(campaignCompanionStates)
          .innerJoin(npcTemplates, eq(campaignCompanionStates.npcTemplateId, npcTemplates.id))
          .where(eq(campaignCompanionStates.campaignId, campaignId));
        const companion = targetId
          ? rows.find((entry) => entry.stateId === targetId || entry.npcTemplateId === targetId)
          : rows[0];
        if (!companion) {
          return reply.status(400).send({ error: "No valid companion target for Thread Sight." });
        }
        analysisTitle = `Thread Sight: ${companion.name}`;
        lines.push(`Bond marker: ${companion.relationshipValue}`);
        lines.push(`Status: ${companion.hpCurrent}/${companion.hpMax}`);
        lines.push(`Disposition: ${companion.personality}`);
        detail.targetId = companion.stateId;
      }

      const responseContent = `${analysisTitle}\n- ${lines.join("\n- ")}`;
      const nextTurnNumber = (lastTurn?.turnNumber ?? 0) + 1;
      const now = Date.now();

      await db.insert(turnHistory).values({
        id: crypto.randomUUID(),
        campaignId,
        turnNumber: nextTurnNumber,
        playerInput: `Thread Sight on ${targetType}${targetId ? ` (${targetId})` : ""}`,
        narration: responseContent,
        resolvedResultJson: JSON.stringify({
          success: true,
          rejectionReason: null,
          changes: [
            {
              type: "status",
              target: "thread-sight",
              targetType,
              targetId: detail.targetId ?? null
            }
          ],
          rollDetails: null
        })
      });

      await upsertRollingSummary({
        campaignId,
        turnNumber: nextTurnNumber,
        playerInput: `Thread Sight on ${targetType}`,
        responseContent,
        existingSummary: rollingSummaryRow?.summaryText ?? null
      });

      await finalizeLatestWriterVariantGroup(campaignId);
      await db.insert(chatMessages).values({
        id: crypto.randomUUID(),
        campaignId,
        turnNumber: nextTurnNumber,
        role: "user",
        speakerId: null,
        content: `Thread Sight on ${targetType}${targetId ? ` (${targetId})` : ""}`,
        metadataJson: stringifyMetadata({
          source: "thread-sight",
          actionType: "inspect"
        }),
        createdAt: new Date(now).toISOString()
      });
      await db.insert(chatMessages).values({
        id: crypto.randomUUID(),
        campaignId,
        turnNumber: nextTurnNumber,
        role: "system",
        speakerId: null,
        content: responseContent,
        metadataJson: stringifyMetadata({
          source: "thread-sight",
          actionType: "inspect",
          responseRole: "system"
        }),
        createdAt: new Date(now + 1).toISOString()
      });

      return reply.status(200).send({
        title: analysisTitle,
        lines,
        detail
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to execute Thread Sight." });
    }
  });
};
