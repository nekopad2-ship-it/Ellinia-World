import { and, eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { campaignIdParamSchema } from "@ellinia/shared";
import { db } from "../db/client.js";
import {
  campaigns,
  inventoryItems,
  itemTemplates,
  locations,
  playerState,
  questProgress,
  questTemplates,
  sceneState
} from "../db/schema.js";
import { buildAvailableActions, derivePhase, serializeAvailableActions } from "../engine/phase.js";

const valueBodySchema = z.object({
  value: z.number().int()
});

const completeQuestBodySchema = z.object({
  questId: z.string().min(1)
});

const giveItemBodySchema = z.object({
  itemTemplateId: z.string().min(1),
  quantity: z.number().int().positive()
});

type ActiveEnemy = {
  instanceId: string;
  hp_current?: number;
};

export const debugRoute: FastifyPluginAsync = async (app) => {
  app.patch("/campaigns/:id/debug/hp", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const bodyResult = valueBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;
    const hpValue = bodyResult.data.value;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      await db
        .update(playerState)
        .set({ hpCurrent: hpValue })
        .where(eq(playerState.campaignId, campaignId));

      return reply.status(200).send({ success: true, hpCurrent: hpValue });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to set HP." });
    }
  });

  app.patch("/campaigns/:id/debug/xp", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const bodyResult = valueBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;
    const xpValue = bodyResult.data.value;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      await db
        .update(playerState)
        .set({ xpCurrent: xpValue })
        .where(eq(playerState.campaignId, campaignId));

      return reply.status(200).send({ success: true, xpCurrent: xpValue });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to set XP." });
    }
  });

  app.post("/campaigns/:id/debug/kill-enemies", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const [scene] = await db
        .select({
          id: sceneState.id,
          locationId: sceneState.locationId,
          activeEnemiesJson: sceneState.activeEnemiesJson
        })
        .from(sceneState)
        .where(eq(sceneState.campaignId, campaignId))
        .limit(1);
      if (!scene) {
        return reply.status(404).send({ error: "Scene not found." });
      }

      let enemies: ActiveEnemy[] = [];
      try {
        const parsed = JSON.parse(scene.activeEnemiesJson) as ActiveEnemy[];
        if (Array.isArray(parsed)) enemies = parsed;
      } catch {
        enemies = [];
      }

      const killedEnemies = enemies.map((enemy) => ({
        ...enemy,
        hp_current: 0
      }));

      await db
        .update(sceneState)
        .set({
          activeEnemiesJson: JSON.stringify(killedEnemies),
          inCombat: false
        })
        .where(eq(sceneState.campaignId, campaignId));
      const [location] = await db
        .select({
          isSafe: locations.isSafe,
          restEligible: locations.restEligible,
          craftingStations: locations.craftingStations
        })
        .from(locations)
        .where(eq(locations.id, scene.locationId))
        .limit(1);
      if (location) {
        const craftingStations = (() => {
          try {
            const parsed = JSON.parse(location.craftingStations ?? "[]") as unknown;
            return Array.isArray(parsed) ? parsed.map((entry) => String(entry)) : [];
          } catch {
            return [];
          }
        })();
        const phase = derivePhase({
          inCombat: false,
          locationIsSafe: location.isSafe
        });
        const availableActions = buildAvailableActions({
          phase,
          inCombat: false,
          locationIsSafe: location.isSafe,
          restEligible: location.restEligible,
          craftingStations,
          hasHumanoidCombatTarget: false,
          companionNameInScene: null
        });
        await db
          .update(sceneState)
          .set({
            phase,
            availableActionsJson: serializeAvailableActions(availableActions),
            talkActionLabel:
              availableActions.find((entry) => entry.id === "talk")?.label ?? "Talk"
          })
          .where(eq(sceneState.campaignId, campaignId));
      }

      return reply.status(200).send({
        success: true,
        enemiesAffected: killedEnemies.length
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to kill enemies." });
    }
  });

  app.patch("/campaigns/:id/debug/complete-quest", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const bodyResult = completeQuestBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;
    const { questId } = bodyResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const [quest] = await db
        .select({
          id: questProgress.id,
          questTemplateId: questProgress.questTemplateId,
          progressJson: questProgress.progressJson,
          questType: questTemplates.questType,
          objectiveJson: questTemplates.objectiveJson
        })
        .from(questProgress)
        .innerJoin(questTemplates, eq(questProgress.questTemplateId, questTemplates.id))
        .where(and(eq(questProgress.campaignId, campaignId), eq(questProgress.id, questId)))
        .limit(1);
      if (!quest) {
        return reply.status(404).send({ error: "Quest not found for this campaign." });
      }

      const objective = (() => {
        try {
          return JSON.parse(quest.objectiveJson) as { required?: number };
        } catch {
          return {};
        }
      })();

      const nextProgress =
        quest.questType === "kill"
          ? {
              killed: Number(objective.required ?? 10),
              required: Number(objective.required ?? 10)
            }
          : quest.questType === "delivery"
            ? { delivered: true }
            : { escorted: true };

      await db
        .update(questProgress)
        .set({
          status: "completed",
          progressJson: JSON.stringify(nextProgress)
        })
        .where(eq(questProgress.id, quest.id));

      return reply.status(200).send({
        success: true,
        questId: quest.id,
        status: "completed"
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to complete quest." });
    }
  });

  app.post("/campaigns/:id/debug/give-item", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const bodyResult = giveItemBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;
    const { itemTemplateId, quantity } = bodyResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const [itemTemplate] = await db
        .select({ id: itemTemplates.id })
        .from(itemTemplates)
        .where(eq(itemTemplates.id, itemTemplateId))
        .limit(1);
      if (!itemTemplate) {
        return reply.status(404).send({ error: "Item template not found." });
      }

      const [existing] = await db
        .select({
          id: inventoryItems.id,
          quantity: inventoryItems.quantity
        })
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.campaignId, campaignId),
            eq(inventoryItems.itemTemplateId, itemTemplateId)
          )
        )
        .limit(1);

      if (existing) {
        await db
          .update(inventoryItems)
          .set({
            quantity: existing.quantity + quantity
          })
          .where(eq(inventoryItems.id, existing.id));
      } else {
        await db.insert(inventoryItems).values({
          id: crypto.randomUUID(),
          campaignId,
          itemTemplateId,
          quantity,
          isEquipped: false
        });
      }

      return reply.status(200).send({
        success: true,
        itemTemplateId,
        quantityAdded: quantity
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to give item." });
    }
  });
};
