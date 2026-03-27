import { and, eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { campaignIdParamSchema } from "@ellinia/shared";
import { db } from "../db/client.js";
import { campaigns, questProgress, questTemplates } from "../db/schema.js";

const acceptQuestParamsSchema = z.object({
  id: z.string().min(1),
  questId: z.string().min(1)
});

export const questsRoute: FastifyPluginAsync = async (app) => {
  app.get("/campaigns/:id/quests", async (request, reply) => {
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

      const rows = await db
        .select({
          id: questProgress.id,
          campaignId: questProgress.campaignId,
          questTemplateId: questProgress.questTemplateId,
          status: questProgress.status,
          progressJson: questProgress.progressJson,
          createdAt: questProgress.createdAt,
          updatedAt: questProgress.updatedAt,
          template: {
            id: questTemplates.id,
            name: questTemplates.name,
            description: questTemplates.description,
            questType: questTemplates.questType,
            objectiveJson: questTemplates.objectiveJson,
            xpReward: questTemplates.xpReward
          }
        })
        .from(questProgress)
        .innerJoin(questTemplates, eq(questProgress.questTemplateId, questTemplates.id))
        .where(eq(questProgress.campaignId, campaignId));

      return reply.status(200).send(rows);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to load quest progress." });
    }
  });

  app.post("/campaigns/:id/quests/:questId/accept", async (request, reply) => {
    const paramsResult = acceptQuestParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id: campaignId, questId } = paramsResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const [questTemplate] = await db
        .select()
        .from(questTemplates)
        .where(eq(questTemplates.id, questId))
        .limit(1);
      if (!questTemplate) {
        return reply.status(404).send({ error: "Quest template not found." });
      }

      const [existing] = await db
        .select({ id: questProgress.id })
        .from(questProgress)
        .where(
          and(eq(questProgress.campaignId, campaignId), eq(questProgress.questTemplateId, questId))
        )
        .limit(1);
      if (existing) {
        return reply.status(400).send({ error: "Quest already accepted for this campaign." });
      }

      const objective = (() => {
        try {
          return JSON.parse(questTemplate.objectiveJson) as Record<string, unknown>;
        } catch {
          return {};
        }
      })();

      let progress: Record<string, unknown>;
      if (questTemplate.questType === "kill") {
        const required = Number(objective.required ?? 10);
        progress = { killed: 0, required };
      } else if (questTemplate.questType === "delivery") {
        progress = { delivered: false };
      } else {
        progress = { escorted: false };
      }

      const id = crypto.randomUUID();
      await db.insert(questProgress).values({
        id,
        campaignId,
        questTemplateId: questId,
        status: "active",
        progressJson: JSON.stringify(progress)
      });

      const [created] = await db
        .select()
        .from(questProgress)
        .where(eq(questProgress.id, id))
        .limit(1);

      return reply.status(201).send(created);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to accept quest." });
    }
  });
};
