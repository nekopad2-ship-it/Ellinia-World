import { and, eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { db } from "../db/client.js";
import {
  campaigns,
  playerState,
  skillTemplates,
  unlockedSkills
} from "../db/schema.js";

const unlockSkillParamsSchema = z.object({
  id: z.string().min(1),
  skillId: z.string().min(1)
});

export const skillsRoute: FastifyPluginAsync = async (app) => {
  app.post("/campaigns/:id/skills/:skillId/unlock", async (request, reply) => {
    const paramsResult = unlockSkillParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id: campaignId, skillId } = paramsResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const [player] = await db
        .select({ classId: playerState.classId })
        .from(playerState)
        .where(eq(playerState.campaignId, campaignId))
        .limit(1);
      if (!player) {
        return reply.status(404).send({ error: "Player state not found." });
      }

      const [skill] = await db
        .select()
        .from(skillTemplates)
        .where(eq(skillTemplates.id, skillId))
        .limit(1);
      if (!skill) {
        return reply.status(404).send({ error: "Skill not found." });
      }

      if (skill.classId !== player.classId) {
        return reply.status(400).send({ error: "This skill does not belong to your class." });
      }

      const [existing] = await db
        .select({ id: unlockedSkills.id })
        .from(unlockedSkills)
        .where(
          and(
            eq(unlockedSkills.campaignId, campaignId),
            eq(unlockedSkills.skillTemplateId, skillId)
          )
        )
        .limit(1);
      if (existing) {
        return reply.status(400).send({ error: "Skill already unlocked." });
      }

      const id = crypto.randomUUID();
      await db.insert(unlockedSkills).values({
        id,
        campaignId,
        skillTemplateId: skillId,
        cooldownRemaining: 0
      });

      const [created] = await db
        .select()
        .from(unlockedSkills)
        .where(eq(unlockedSkills.id, id))
        .limit(1);

      return reply.status(201).send(created);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to unlock skill." });
    }
  });
};
