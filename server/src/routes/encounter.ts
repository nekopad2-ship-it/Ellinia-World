import { eq, inArray } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { campaignIdParamSchema } from "@ellinia/shared";
import { db } from "../db/client.js";
import { campaigns, locations, monsterTemplates, sceneState } from "../db/schema.js";

const encounterBodySchema = z.object({
  locationId: z.string().min(1),
  count: z.number().int().min(1).max(2).optional()
});

const locationEnemyPools: Record<string, string[]> = {
  "henesys-outskirts": ["orange-mushroom", "pig", "ribbon-pig"]
};

function pickRandom<T>(items: T[], count: number): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}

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

      const pool = locationEnemyPools[locationId];
      if (!pool || pool.length === 0) {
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
          xp_reward: template.xpReward
        };
      });

      await db
        .update(sceneState)
        .set({
          locationId,
          activeEnemiesJson: JSON.stringify(activeEnemies),
          inCombat: true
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
