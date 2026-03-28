import { and, desc, eq, ne } from "drizzle-orm";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { campaignIdParamSchema } from "@ellinia/shared";
import { db } from "../db/client.js";
import {
  campaigns,
  chatMessages,
  classTemplates,
  companionState,
  npcTemplates,
  playerState,
  turnHistory
} from "../db/schema.js";
import { buildTurnMetadata, stringifyMetadata } from "../llm/chatMetadata.js";
import { finalizeLatestWriterVariantGroup } from "../llm/writerVariants.js";

const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_MODEL = "deepseek-chat";

const companionParamsSchema = campaignIdParamSchema.extend({
  npcId: z.string().min(1)
});

function extensionFromMime(mimeType?: string | null): "jpg" | "png" | "webp" | null {
  if (!mimeType) return null;
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") return "jpg";
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return null;
}

function normalizeCompanionReply(content: string, companionName: string): string {
  const trimmed = content.trim();
  const normalizedContent = trimmed.toLowerCase();
  const prefixes = [`${companionName}:`, `${companionName} -`, `${companionName} --`];

  for (const prefix of prefixes) {
    const normalizedPrefix = prefix.toLowerCase();
    if (normalizedContent.startsWith(normalizedPrefix)) {
      return trimmed.slice(prefix.length).trim();
    }
  }

  return trimmed;
}

function isPayloadTooLargeError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  return (
    code === "FST_ERR_CTP_BODY_TOO_LARGE" ||
    code === "FST_REQ_FILE_TOO_LARGE" ||
    code === "FST_FILES_LIMIT"
  );
}

async function narrateCompanionTalk(input: {
  playerName: string;
  playerClass: string;
  companionName: string;
  companionClass: string;
  companionPersonality: string;
  relationshipValue: number;
  recentHistory: string[];
}) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    throw new Error("Missing DEEPSEEK_API_KEY in environment.");
  }

  const prompt = `[SYSTEM]
You are ${input.companionName}, an in-world companion in Ellinia.
Write one direct in-character reply to the player.
This is chat-first character dialogue, not detached scene narration.
Keep it concise: 3-8 sentences.

Do:
- Speak directly to the player as ${input.companionName}.
- Use first-person voice and short action beats only when natural.
- Keep tone grounded to personality and relationship context.

Do not:
- Write omniscient or detached narrator prose.
- Write a multi-character exchange.
- Add speaker tags, labels, markdown, or section headers.
- Mention mechanics, numbers, or system internals.

[PLAYER]
Name: ${input.playerName}
Class: ${input.playerClass}

[COMPANION]
Name: ${input.companionName}
Class: ${input.companionClass}
Personality: ${input.companionPersonality}
Relationship value: ${input.relationshipValue}

[RECENT HISTORY]
${JSON.stringify(input.recentHistory)}
`;

  const response = await fetch(DEEPSEEK_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: DEEPSEEK_MODEL,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 220,
      temperature: 1.0,
      top_p: 1.0
    })
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `DeepSeek API error (${response.status} ${response.statusText}): ${errorBody}`
    );
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const narration = payload.choices?.[0]?.message?.content?.trim();
  if (!narration) {
    throw new Error("DeepSeek API returned no dialogue content.");
  }
  return normalizeCompanionReply(narration, input.companionName);
}

export const companionsRoute: FastifyPluginAsync = async (app) => {
  app.post("/campaigns/:id/companions/:npcId/activate", async (request, reply) => {
    const paramsResult = companionParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id: campaignId, npcId } = paramsResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) return reply.status(404).send({ error: "Campaign not found." });

      const [npc] = await db
        .select({
          id: npcTemplates.id,
          isCompanion: npcTemplates.isCompanion,
          hp: npcTemplates.hp
        })
        .from(npcTemplates)
        .where(eq(npcTemplates.id, npcId))
        .limit(1);
      if (!npc || !npc.isCompanion) {
        return reply.status(404).send({ error: "Companion NPC not found." });
      }

      const [existing] = await db
        .select()
        .from(companionState)
        .where(
          and(
            eq(companionState.campaignId, campaignId),
            eq(companionState.npcTemplateId, npcId)
          )
        )
        .limit(1);

      if (existing && existing.hpCurrent <= 0) {
        return reply.status(400).send({ error: "This companion has fallen." });
      }

      const activeCompanions = await db
        .select({ id: companionState.id })
        .from(companionState)
        .where(
          and(
            eq(companionState.campaignId, campaignId),
            eq(companionState.isActive, true),
            ne(companionState.npcTemplateId, npcId)
          )
        );
      if (activeCompanions.length >= 2) {
        return reply.status(400).send({ error: "You can only have two active companions." });
      }

      if (existing) {
        await db
          .update(companionState)
          .set({
            isActive: true,
            hpCurrent: Math.max(1, existing.hpCurrent),
            hpMax: npc.hp
          })
          .where(eq(companionState.id, existing.id));
      } else {
        await db.insert(companionState).values({
          id: crypto.randomUUID(),
          campaignId,
          npcTemplateId: npcId,
          isActive: true,
          hpCurrent: npc.hp,
          hpMax: npc.hp,
          relationshipValue: 0
        });
      }

      const [updated] = await db
        .select()
        .from(companionState)
        .where(
          and(
            eq(companionState.campaignId, campaignId),
            eq(companionState.npcTemplateId, npcId)
          )
        )
        .limit(1);

      return reply.status(200).send(updated);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to activate companion." });
    }
  });

  app.post("/campaigns/:id/companions/:npcId/deactivate", async (request, reply) => {
    const paramsResult = companionParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const { id: campaignId, npcId } = paramsResult.data;

    try {
      const [row] = await db
        .select()
        .from(companionState)
        .where(
          and(
            eq(companionState.campaignId, campaignId),
            eq(companionState.npcTemplateId, npcId)
          )
        )
        .limit(1);

      if (!row) {
        return reply.status(404).send({ error: "Companion is not in this campaign." });
      }

      await db
        .update(companionState)
        .set({ isActive: false })
        .where(eq(companionState.id, row.id));

      const [updated] = await db
        .select()
        .from(companionState)
        .where(eq(companionState.id, row.id))
        .limit(1);

      return reply.status(200).send(updated);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to deactivate companion." });
    }
  });

  app.post("/campaigns/:id/companions/:npcId/talk", async (request, reply) => {
    const paramsResult = companionParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const { id: campaignId, npcId } = paramsResult.data;

    try {
      const [[campaign], [player], [companionNpc], [companionRow], [playerClass], [companionClass]] =
        await Promise.all([
          db
            .select({ id: campaigns.id })
            .from(campaigns)
            .where(eq(campaigns.id, campaignId))
            .limit(1),
          db
            .select()
            .from(playerState)
            .where(eq(playerState.campaignId, campaignId))
            .limit(1),
          db
            .select()
            .from(npcTemplates)
            .where(and(eq(npcTemplates.id, npcId), eq(npcTemplates.isCompanion, true)))
            .limit(1),
          db
            .select()
            .from(companionState)
            .where(
              and(
                eq(companionState.campaignId, campaignId),
                eq(companionState.npcTemplateId, npcId),
                eq(companionState.isActive, true)
              )
            )
            .limit(1),
          db
            .select({ name: classTemplates.name })
            .from(classTemplates)
            .innerJoin(playerState, eq(classTemplates.id, playerState.classId))
            .where(eq(playerState.campaignId, campaignId))
            .limit(1),
          db
            .select({ name: classTemplates.name })
            .from(classTemplates)
            .innerJoin(npcTemplates, eq(classTemplates.id, npcTemplates.classId))
            .where(eq(npcTemplates.id, npcId))
            .limit(1)
        ]);

      if (!campaign || !player) {
        return reply.status(404).send({ error: "Campaign not found." });
      }
      if (!companionNpc || !companionRow) {
        return reply.status(404).send({ error: "Active companion not found." });
      }
      if (companionRow.hpCurrent <= 0) {
        return reply.status(400).send({ error: "This companion has fallen." });
      }

      const recentTurns = await db
        .select({
          turnNumber: turnHistory.turnNumber,
          playerInput: turnHistory.playerInput,
          narration: turnHistory.narration
        })
        .from(turnHistory)
        .where(eq(turnHistory.campaignId, campaignId))
        .orderBy(desc(turnHistory.turnNumber))
        .limit(4);
      const [lastTurn] = await db
        .select({ turnNumber: turnHistory.turnNumber })
        .from(turnHistory)
        .where(eq(turnHistory.campaignId, campaignId))
        .orderBy(desc(turnHistory.turnNumber))
        .limit(1);
      const nextTurnNumber = (lastTurn?.turnNumber ?? 0) + 1;

      const narration = await narrateCompanionTalk({
        playerName: player.name,
        playerClass: playerClass?.name ?? player.classId,
        companionName: companionNpc.name,
        companionClass: companionClass?.name ?? companionNpc.classId,
        companionPersonality: companionNpc.personality,
        relationshipValue: companionRow.relationshipValue,
        recentHistory: recentTurns
          .slice()
          .reverse()
          .map((turn) => `Turn ${turn.turnNumber}: ${turn.playerInput}\n${turn.narration}`)
      });

      const relationshipValue = companionRow.relationshipValue + 1;
      await db
        .update(companionState)
        .set({ relationshipValue })
        .where(eq(companionState.id, companionRow.id));

      const resolvedResult = {
        success: true,
        rejectionReason: null,
        changes: [
          {
            type: "status",
            target: companionNpc.id,
            relationshipValue
          }
        ],
        rollDetails: null
      } as const;

      await db.insert(turnHistory).values({
        id: crypto.randomUUID(),
        campaignId,
        turnNumber: nextTurnNumber,
        playerInput: `Talk to ${companionNpc.name}`,
        narration,
        resolvedResultJson: JSON.stringify(resolvedResult)
      });
      await finalizeLatestWriterVariantGroup(campaignId);
      const now = Date.now();
      await db.insert(chatMessages).values({
        id: crypto.randomUUID(),
        campaignId,
        turnNumber: nextTurnNumber,
        role: "user",
        speakerId: null,
        content: `Talk to ${companionNpc.name}`,
        metadataJson: stringifyMetadata({
          source: "companion-talk",
          actionType: "talk",
          inputMode: "say",
          route: {
            resolvedMode: "conversation",
            confidence: "high",
            addresseeHint: companionNpc.id,
            mechanicalIntentHint: "talk",
            reasonCodes: ["explicit-companion-talk-route"]
          },
          responseRole: "char",
          responseSpeakerId: companionNpc.id
        }),
        createdAt: new Date(now).toISOString()
      });
      const companionReplyRole = "char" as const;
      const companionReplySpeakerId = companionNpc.id;
      const companionReplyMetadata = buildTurnMetadata({
        actionType: "talk",
        inputMode: "say",
        routeResult: {
          resolvedMode: "conversation",
          confidence: "high",
          addresseeHint: companionNpc.id,
          mechanicalIntentHint: "talk",
          reasonCodes: ["explicit-companion-talk-route"]
        },
        responseRole: companionReplyRole,
        responseSpeakerId: companionReplySpeakerId,
        memoryTrace: {
          essentialsCount: 0,
          triggeredLoreIds: [],
          canonSliceIds: [],
          rollingSummaryTurn: nextTurnNumber
        }
      });
      companionReplyMetadata.source = "companion-talk";

      await db.insert(chatMessages).values({
        id: crypto.randomUUID(),
        campaignId,
        turnNumber: nextTurnNumber,
        role: companionReplyRole,
        speakerId: companionReplySpeakerId,
        content: narration,
        metadataJson: stringifyMetadata(companionReplyMetadata),
        createdAt: new Date(now + 1).toISOString()
      });

      return reply.status(200).send({
        narration,
        resolvedResult,
        replyRole: companionReplyRole,
        replySpeakerId: companionReplySpeakerId
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to talk to companion." });
    }
  });

  app.post("/campaigns/:id/companions/:npcId/portrait", async (request, reply) => {
    const paramsResult = companionParamsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id: campaignId, npcId } = paramsResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) return reply.status(404).send({ error: "Campaign not found." });

      const [companion] = await db
        .select({ id: companionState.id })
        .from(companionState)
        .where(
          and(
            eq(companionState.campaignId, campaignId),
            eq(companionState.npcTemplateId, npcId)
          )
        )
        .limit(1);
      if (!companion) {
        return reply.status(404).send({ error: "Companion not found in campaign." });
      }

      const file = await request.file();
      if (!file) {
        return reply.status(400).send({ error: "Missing portrait file." });
      }
      const ext = extensionFromMime(file.mimetype);
      if (!ext) {
        return reply.status(400).send({ error: "Only jpg, png, and webp are supported." });
      }

      const bytes = await file.toBuffer();
      const uploadsDir = path.join(process.cwd(), "uploads", "portraits");
      await mkdir(uploadsDir, { recursive: true });
      const filename = `companion-${campaignId}-${npcId}.${ext}`;
      const absolutePath = path.join(uploadsDir, filename);
      const portraitPath = `/uploads/portraits/${filename}`;
      await writeFile(absolutePath, bytes);

      await db
        .update(companionState)
        .set({ portraitPath })
        .where(eq(companionState.id, companion.id));

      return reply.status(200).send({ portraitUrl: portraitPath });
    } catch (error) {
      if (isPayloadTooLargeError(error)) {
        return reply.status(413).send({
          code: "payload_too_large",
          error: "Upload exceeds the 8MB limit."
        });
      }
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to upload companion portrait." });
    }
  });
};
