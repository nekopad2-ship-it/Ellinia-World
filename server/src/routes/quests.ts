import { eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { campaignIdParamSchema } from "@ellinia/shared";
import { db } from "../db/client.js";
import { campaigns } from "../db/schema.js";
import { acceptQuestRun, listCampaignQuestRuns } from "../runtime/questRuntime.js";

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

      const rows = await listCampaignQuestRuns(db, campaignId);
      return reply.status(200).send(
        rows.map((entry) => ({
          ...entry,
          status:
            entry.status === "completed"
              ? "completed"
              : entry.status === "active"
                ? "active"
                : "failed"
        }))
      );
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to load quest runs." });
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

      const accepted = await acceptQuestRun({
        database: db,
        campaignId,
        questTemplateId: questId
      });

      if (!accepted.ok) {
        if (accepted.code === "campaign_not_found") {
          return reply.status(404).send({ error: "Campaign not found." });
        }
        if (accepted.code === "template_not_found") {
          return reply.status(404).send({ error: "Quest template not found." });
        }
        if (accepted.code === "already_active") {
          return reply.status(400).send({ error: "Quest already active for this campaign." });
        }
        if (accepted.code === "non_repeatable_already_taken") {
          return reply
            .status(400)
            .send({ error: "This quest is non-repeatable and was already accepted." });
        }
      }

      if (!accepted.row) {
        return reply.status(500).send({ error: "Quest accepted but row could not be loaded." });
      }
      return reply.status(201).send(accepted.row);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to accept quest." });
    }
  });
};
