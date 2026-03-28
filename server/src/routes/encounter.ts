import { eq, inArray } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { campaignIdParamSchema } from "@ellinia/shared";
import { db } from "../db/client.js";
import { buildAvailableActions, derivePhase, serializeAvailableActions } from "../engine/phase.js";
import { locationEnemyPools, pickRandom } from "../engine/locationEnemyPools.js";
import { campaigns, locations, monsterHabitats, monsterTemplates, sceneState } from "../db/schema.js";

const encounterBodySchema = z.object({
  locationId: z.string().min(1),
  count: z.number().int().min(1).max(2).optional()
});

export const encounterRoute: FastifyPluginAsync = async (app) => {
  app.post("/campaigns/:id/encounter", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const bodyResult = encounterBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;
    const { locationId } = bodyResult.data;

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
        .select()
        .from(sceneState)
        .where(eq(sceneState.campaignId, campaignId))
        .limit(1);
      if (!scene) {
        return reply.status(404).send({ error: "Scene state not found." });
      }

      const [location] = await db
        .select()
        .from(locations)
        .where(eq(locations.id, locationId))
        .limit(1);
      if (!location) {
        return reply.status(404).send({ error: "Location not found." });
      }

      const habitatRows = await db
        .select({
          monsterTemplateId: monsterHabitats.monsterTemplateId,
          spawnWeight: monsterHabitats.spawnWeight
        })
        .from(monsterHabitats)
        .where(eq(monsterHabitats.worldLocationId, locationId));

      const canonicalPool = habitatRows.flatMap((row) => {
        const weight = Math.max(1, Number(row.spawnWeight ?? 1));
        return Array.from({ length: weight }, () => row.monsterTemplateId);
      });
      const pool = canonicalPool.length > 0 ? canonicalPool : (locationEnemyPools[locationId] ?? []);
      if (pool.length === 0) {
        return reply.status(400).send({ error: "No encounter pool configured for this location." });
      }

      const count = bodyResult.data.count ?? (Math.random() < 0.5 ? 1 : 2);
      const selectedIds = pickRandom(pool, Math.min(count, pool.length));

      const templates = await db
        .select()
        .from(monsterTemplates)
        .where(inArray(monsterTemplates.id, selectedIds));
      if (templates.length !== selectedIds.length) {
        return reply.status(404).send({ error: "One or more enemy templates not found." });
      }

      const byId = new Map(templates.map((template) => [template.id, template]));
      const activeEnemies = selectedIds.map((templateId) => {
        const template = byId.get(templateId)!;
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
          entityType: "monster"
        };
      });
      const craftingStations = (() => {
        try {
          const parsed = JSON.parse(location.craftingStations ?? "[]") as unknown;
          return Array.isArray(parsed) ? parsed.map((entry) => String(entry)) : [];
        } catch {
          return [];
        }
      })();
      const phase = derivePhase({
        inCombat: true,
        locationIsSafe: location.isSafe
      });
      const availableActions = buildAvailableActions({
        phase,
        inCombat: true,
        locationIsSafe: location.isSafe,
        restEligible: location.restEligible,
        craftingStations,
        hasHumanoidCombatTarget: false,
        companionNameInScene: null
      });
      const talkActionLabel =
        availableActions.find((entry) => entry.id === "talk")?.label ?? "Negotiate";

      await db
        .update(sceneState)
        .set({
          locationId,
          activeEnemiesJson: JSON.stringify(activeEnemies),
          inCombat: true,
          phase,
          availableActionsJson: serializeAvailableActions(availableActions),
          talkActionLabel
        })
        .where(eq(sceneState.campaignId, campaignId));

      const [updatedScene] = await db
        .select()
        .from(sceneState)
        .where(eq(sceneState.campaignId, campaignId))
        .limit(1);

      return reply.status(200).send(updatedScene);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to start encounter." });
    }
  });
};
