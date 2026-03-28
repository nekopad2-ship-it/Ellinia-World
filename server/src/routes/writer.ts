import { and, desc, eq, lt } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  campaignIdParamSchema,
  narrationRequestSchema,
  type AssistantChatMessageRole,
  type ChatMessageMetadata,
  type TurnInputMode,
  type TurnRouteResult
} from "@ellinia/shared";
import { db } from "../db/client.js";
import {
  campaignCompanionStates,
  campaignMemorySummary,
  campaigns,
  characterCards,
  chatMessages,
  classTemplates,
  locations,
  npcTemplates,
  personaProfiles,
  playerState,
  sceneState,
  turnHistory
} from "../db/schema.js";
import { narrate } from "../llm/narrate.js";
import { buildMemoryContext } from "../llm/memoryStack.js";
import { buildTurnMetadata, parseMetadata, stringifyMetadata } from "../llm/chatMetadata.js";
import {
  buildVariantSnippet,
  buildWriterVariant,
  isNearDuplicate,
  isAssistantRole,
  selectWriterVariant,
  upsertWriterVariantGroup
} from "../llm/writerVariants.js";

const editLastBodySchema = z.object({
  content: z.string().min(1)
});

const selectVariantBodySchema = z.object({
  variantId: z.string().min(1)
});

const RETRY_ATTEMPT_TEMPERATURES = [1.2, 1.3, 1.4, 1.5] as const;
const DISTINCT_VARIANT_ERROR_CODE = "distinct_variant_unavailable";
const CAMPAIGN_CHARACTER_REQUIRED_CODE = "campaign_character_required";

class DistinctVariantUnavailableError extends Error {
  readonly code = DISTINCT_VARIANT_ERROR_CODE;

  constructor() {
    super("Could not generate a distinct variant. Try again.");
  }
}

class CampaignCharacterRequiredError extends Error {
  readonly code = CAMPAIGN_CHARACTER_REQUIRED_CODE;

  constructor() {
    super(
      "This campaign has no selected character thread owner. Attach a character to continue."
    );
  }
}

type WriterExchangeMessage = {
  id: string;
  role: string;
  speakerId: string | null;
  content: string;
  turnNumber: number | null;
  metadataJson: string | null;
  createdAt: string;
};

type WriterExchange = {
  userMessage: WriterExchangeMessage;
  responseMessage: WriterExchangeMessage & { role: AssistantChatMessageRole };
  route: TurnRouteResult;
  inputMode: TurnInputMode;
  actionType: string;
};

function baseResolvedResult() {
  return {
    success: true,
    rejectionReason: null,
    changes: [],
    rollDetails: null
  } as const;
}

function defaultWriterRoute(): TurnRouteResult {
  return {
    resolvedMode: "conversation",
    confidence: "medium",
    addresseeHint: null,
    mechanicalIntentHint: null,
    reasonCodes: ["writer-retry-default-route"]
  };
}

function uniqueTexts(values: string[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(trimmed);
  }
  return output;
}

function collectPriorVariantTexts(exchange: WriterExchange): string[] {
  const metadata = parseMetadata(exchange.responseMessage.metadataJson);
  const variantContents =
    metadata?.writerVariantGroup?.variants.map((variant) => variant.content) ?? [];

  return uniqueTexts([...variantContents, exchange.responseMessage.content]);
}

function isDuplicateAgainstExisting(candidate: string, existingContents: string[]): boolean {
  return existingContents.some((existing) => isNearDuplicate(candidate, existing));
}

async function findLastWriterExchange(campaignId: string): Promise<WriterExchange | null | { error: string }> {
  const messages = await db
    .select({
      id: chatMessages.id,
      role: chatMessages.role,
      speakerId: chatMessages.speakerId,
      content: chatMessages.content,
      turnNumber: chatMessages.turnNumber,
      metadataJson: chatMessages.metadataJson,
      createdAt: chatMessages.createdAt
    })
    .from(chatMessages)
    .where(eq(chatMessages.campaignId, campaignId))
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(80);

  const responseMessage = messages.find((message) => isAssistantRole(message.role));
  if (!responseMessage || !isAssistantRole(responseMessage.role)) return null;
  const assistantResponseMessage: WriterExchange["responseMessage"] = {
    ...responseMessage,
    role: responseMessage.role
  };

  const responseMetadata = parseMetadata(assistantResponseMessage.metadataJson);
  const parentUserMessageId = responseMetadata?.writerVariantGroup?.parentUserMessageId;

  let userMessage: WriterExchangeMessage | undefined;
  if (parentUserMessageId) {
    userMessage = messages.find((message) => message.role === "user" && message.id === parentUserMessageId);
  }
  if (!userMessage && responseMessage.turnNumber !== null) {
    userMessage = messages.find(
      (message) => message.role === "user" && message.turnNumber === assistantResponseMessage.turnNumber
    );
  }
  if (!userMessage) {
    userMessage = messages.find(
      (message) => message.role === "user" && message.createdAt <= assistantResponseMessage.createdAt
    );
  }

  if (!userMessage) {
    return { error: "No matching user message found for the latest assistant response." };
  }

  return {
    userMessage,
    responseMessage: assistantResponseMessage,
    route: responseMetadata?.route ?? defaultWriterRoute(),
    inputMode: responseMetadata?.inputMode ?? "free-story",
    actionType: responseMetadata?.actionType ?? "talk"
  };
}

async function regenerateExchangeResponse(args: {
  campaignId: string;
  exchange: WriterExchange;
  generationKind: "retry" | "edit";
}) {
  const [campaign] = await db
    .select({
      id: campaigns.id,
      characterCardId: campaigns.characterCardId,
      personaId: campaigns.personaId
    })
    .from(campaigns)
    .where(eq(campaigns.id, args.campaignId))
    .limit(1);
  if (!campaign) throw new Error("Campaign not found.");
  if (!campaign.characterCardId) throw new CampaignCharacterRequiredError();

  const [[player], [scene], [classTemplate], [activeCharacter], [campaignPersona], [rollingSummaryRow]] =
    await Promise.all([
    db.select().from(playerState).where(eq(playerState.campaignId, args.campaignId)).limit(1),
    db.select().from(sceneState).where(eq(sceneState.campaignId, args.campaignId)).limit(1),
    db
      .select({ id: classTemplates.id, name: classTemplates.name, isSupport: classTemplates.isSupport })
      .from(classTemplates)
      .innerJoin(playerState, eq(classTemplates.id, playerState.classId))
      .where(eq(playerState.campaignId, args.campaignId))
      .limit(1),
    db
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
      .from(characterCards)
      .where(eq(characterCards.id, campaign.characterCardId))
      .limit(1),
    campaign.personaId == null
      ? Promise.resolve([])
      : db
          .select({
            id: personaProfiles.id,
            name: personaProfiles.name,
            personality: personaProfiles.personality,
            description: personaProfiles.description,
            scenario: personaProfiles.scenario,
            backstory: personaProfiles.backstory,
            classId: personaProfiles.classId
          })
          .from(personaProfiles)
          .where(eq(personaProfiles.id, campaign.personaId))
          .limit(1),
    db
      .select({
        summaryText: campaignMemorySummary.summaryText,
        basedOnTurnNumber: campaignMemorySummary.basedOnTurnNumber
      })
      .from(campaignMemorySummary)
      .where(eq(campaignMemorySummary.campaignId, args.campaignId))
      .limit(1)
    ]);

  if (!player || !scene || !classTemplate) {
    throw new Error("Campaign runtime state not found.");
  }
  if (!activeCharacter) {
    throw new CampaignCharacterRequiredError();
  }
  const personaIdentityName = campaignPersona?.name ?? player.name;
  const personaIdentityClassId = campaignPersona?.classId ?? player.classId;
  const personaIdentityClassName =
    campaignPersona?.classId && campaignPersona.classId !== player.classId
      ? campaignPersona.classId
      : classTemplate.name;

  const [location] = await db
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(eq(locations.id, scene.locationId))
    .limit(1);
  if (!location) {
    throw new Error("Location not found.");
  }

  const companions = await db
    .select({
      id: campaignCompanionStates.id,
      npcTemplateId: campaignCompanionStates.npcTemplateId,
      name: npcTemplates.name,
      personality: npcTemplates.personality,
      className: classTemplates.name,
      relationshipValue: campaignCompanionStates.relationshipValue,
      isActive: campaignCompanionStates.isActive,
      hpCurrent: campaignCompanionStates.hpCurrent,
      hpMax: campaignCompanionStates.hpMax
    })
    .from(campaignCompanionStates)
    .innerJoin(npcTemplates, eq(campaignCompanionStates.npcTemplateId, npcTemplates.id))
    .innerJoin(classTemplates, eq(npcTemplates.classId, classTemplates.id))
    .where(
      and(
        eq(campaignCompanionStates.campaignId, args.campaignId),
        eq(campaignCompanionStates.isActive, true)
      )
    );

  const recentTurns = await db
    .select({
      turnNumber: turnHistory.turnNumber,
      playerInput: turnHistory.playerInput,
      narration: turnHistory.narration
    })
    .from(turnHistory)
    .where(
      args.exchange.responseMessage.turnNumber === null
        ? eq(turnHistory.campaignId, args.campaignId)
        : and(
            eq(turnHistory.campaignId, args.campaignId),
            lt(turnHistory.turnNumber, args.exchange.responseMessage.turnNumber)
          )
    )
    .orderBy(desc(turnHistory.turnNumber))
    .limit(5);

  const memoryContext = buildMemoryContext({
    locationId: scene.locationId,
    locationName: location.name,
    playerName: personaIdentityName,
    playerClassId: personaIdentityClassId,
    playerClassName: personaIdentityClassName,
    playerClassIsSupport: classTemplate.isSupport,
    activeCharacterName: activeCharacter?.name,
    activeCharacterClassId: activeCharacter?.classId,
    companions: companions.map((companion) => ({
      name: companion.name,
      relationshipValue: companion.relationshipValue,
      isActive: companion.isActive
    })),
    rollingSummary: rollingSummaryRow?.summaryText ?? null,
    includeSageHooks: true
  });

  const responseRole = args.exchange.responseMessage.role;
  const responseSpeakerId = args.exchange.responseMessage.speakerId;
  const activeCharacterCard = activeCharacter
    ? {
        id: activeCharacter.id,
        name: activeCharacter.name,
        personality: activeCharacter.personality,
        description: activeCharacter.description,
        scenario: activeCharacter.scenario,
        backstory: activeCharacter.backstory,
        classId: activeCharacter.classId,
        first_message: activeCharacter.first_message,
        example_messages: activeCharacter.example_messages ?? ""
      }
    : undefined;
  const baseNarrationRequest = narrationRequestSchema.parse({
    resolvedResult: baseResolvedResult(),
    sceneContext: {
      locationId: scene.locationId,
      activeEnemies: (() => {
        try {
          return JSON.parse(scene.activeEnemiesJson) as unknown[];
        } catch {
          return [];
        }
      })(),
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
    personaProfile: campaignPersona
      ? {
          id: campaignPersona.id,
          name: campaignPersona.name,
          personality: campaignPersona.personality,
          description: campaignPersona.description,
          scenario: campaignPersona.scenario,
          backstory: campaignPersona.backstory,
          classId: campaignPersona.classId
        }
      : undefined,
    activeCharacterCard,
    companionCards: companions.map((companion) => ({
      id: companion.npcTemplateId,
      name: companion.name,
      personality: companion.personality,
      class: companion.className
    })),
    replyMode: responseRole === "char" ? "char-primary" : "narrator-primary",
    playerUtterance: args.exchange.userMessage.content,
    resolvedMode: args.exchange.route.resolvedMode,
    inputMode: args.exchange.inputMode,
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

  const existingVariantContents = collectPriorVariantTexts(args.exchange);
  const rejectedCandidates: string[] = [];
  let narration: string | null = null;

  for (let attemptIndex = 0; attemptIndex < RETRY_ATTEMPT_TEMPERATURES.length; attemptIndex += 1) {
    const candidate = await narrate(baseNarrationRequest, {
      campaignId: args.campaignId,
      temperatureOverride: RETRY_ATTEMPT_TEMPERATURES[attemptIndex],
      retryGuidance: {
        previousVariantSnippets: uniqueTexts([
          ...existingVariantContents,
          ...rejectedCandidates
        ]).map((content) => buildVariantSnippet(content, 28)),
        attemptNumber: attemptIndex + 1,
        maxAttempts: RETRY_ATTEMPT_TEMPERATURES.length
      }
    });

    const comparisonPool = uniqueTexts([...existingVariantContents, ...rejectedCandidates]);
    if (!isDuplicateAgainstExisting(candidate, comparisonPool)) {
      narration = candidate;
      break;
    }

    rejectedCandidates.push(candidate);
  }

  if (!narration) {
    throw new DistinctVariantUnavailableError();
  }

  const responseRoleForMetadata =
    responseRole === "char" || responseRole === "narrator" ? responseRole : undefined;

  const generatedMetadata = buildTurnMetadata({
    actionType: args.exchange.actionType,
    inputMode: args.exchange.inputMode,
    routeResult: args.exchange.route,
    responseRole: responseRoleForMetadata,
    responseSpeakerId: responseRoleForMetadata ? responseSpeakerId : null,
    memoryTrace: {
      ...memoryContext.trace,
      rollingSummaryTurn: rollingSummaryRow?.basedOnTurnNumber ?? null
    }
  });

  const responseMetadata = parseMetadata(args.exchange.responseMessage.metadataJson);
  const mergedMetadata: ChatMessageMetadata = {
    ...(responseMetadata ?? generatedMetadata),
    ...generatedMetadata,
    source: "writer-control",
    writerControl: {
      kind: args.generationKind,
      originMessageId: args.exchange.responseMessage.id,
      status: "applied"
    }
  };

  const nextVariant = buildWriterVariant({
    id: crypto.randomUUID(),
    role: responseRole,
    speakerId: responseSpeakerId,
    content: narration,
    createdAt: new Date().toISOString(),
    source: args.generationKind === "retry" ? "retry" : "edit"
  });

  const variantUpdate = upsertWriterVariantGroup({
    metadata: mergedMetadata,
    parentUserMessageId: args.exchange.userMessage.id,
    responseMessage: {
      id: args.exchange.responseMessage.id,
      role: responseRole,
      speakerId: responseSpeakerId,
      content: args.exchange.responseMessage.content,
      createdAt: args.exchange.responseMessage.createdAt
    },
    nextVariant
  });

  await db
    .update(chatMessages)
    .set({
      role: responseRole,
      speakerId: responseSpeakerId,
      content: narration,
      metadataJson: stringifyMetadata(variantUpdate.metadata)
    })
    .where(eq(chatMessages.id, args.exchange.responseMessage.id));

  if (args.exchange.responseMessage.turnNumber !== null) {
    await db
      .update(turnHistory)
      .set({
        playerInput: args.exchange.userMessage.content,
        narration
      })
      .where(
        and(
          eq(turnHistory.campaignId, args.campaignId),
          eq(turnHistory.turnNumber, args.exchange.responseMessage.turnNumber)
        )
      );
  }

  return {
    narration,
    replyRole: responseRole,
    replySpeakerId: responseSpeakerId,
    responseMessageId: args.exchange.responseMessage.id,
    selectedVariantId: variantUpdate.selectedVariant.id,
    selectedVariantIndex: variantUpdate.selectedVariantIndex,
    variantCount: variantUpdate.variantCount
  };
}

export const writerRoute: FastifyPluginAsync = async (app) => {
  app.post("/campaigns/:id/writer/retry-last", async (request, reply) => {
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

      const exchange = await findLastWriterExchange(campaignId);
      if (!exchange) {
        return reply.status(404).send({ error: "No assistant response found to retry." });
      }
      if ("error" in exchange) {
        return reply.status(400).send({ error: exchange.error });
      }

      const regenerated = await regenerateExchangeResponse({
        campaignId,
        exchange,
        generationKind: "retry"
      });

      return reply.status(200).send(regenerated);
    } catch (error) {
      if (error instanceof CampaignCharacterRequiredError) {
        return reply.status(409).send({
          code: error.code,
          error: error.message
        });
      }
      if (error instanceof DistinctVariantUnavailableError) {
        return reply.status(409).send({
          code: error.code,
          error: error.message
        });
      }
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to retry last response." });
    }
  });

  app.post("/campaigns/:id/writer/edit-last", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = editLastBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;

    try {
      const exchange = await findLastWriterExchange(campaignId);
      if (!exchange || "error" in exchange) {
        return reply
          .status(400)
          .send({ error: !exchange ? "No assistant response found." : exchange.error });
      }

      const editedContent = bodyResult.data.content.trim();
      const userMetadata = parseMetadata(exchange.userMessage.metadataJson);
      const nextUserMetadata: ChatMessageMetadata = {
        ...(userMetadata ?? { source: "writer-control" }),
        writerControl: {
          kind: "edit",
          originMessageId: exchange.userMessage.id,
          status: "applied"
        }
      };

      const regenerated = await regenerateExchangeResponse({
        campaignId,
        exchange: {
          ...exchange,
          userMessage: {
            ...exchange.userMessage,
            content: editedContent,
            metadataJson: stringifyMetadata(nextUserMetadata)
          }
        },
        generationKind: "edit"
      });

      await db
        .update(chatMessages)
        .set({
          content: editedContent,
          metadataJson: stringifyMetadata(nextUserMetadata)
        })
        .where(eq(chatMessages.id, exchange.userMessage.id));

      return reply.status(200).send({
        ...regenerated,
        editedUserMessageId: exchange.userMessage.id,
        editedContent
      });
    } catch (error) {
      if (error instanceof CampaignCharacterRequiredError) {
        return reply.status(409).send({
          code: error.code,
          error: error.message
        });
      }
      if (error instanceof DistinctVariantUnavailableError) {
        return reply.status(409).send({
          code: error.code,
          error: error.message
        });
      }
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to edit and regenerate last response." });
    }
  });

  app.post("/campaigns/:id/writer/select-variant", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = selectVariantBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;

    try {
      const exchange = await findLastWriterExchange(campaignId);
      if (!exchange || "error" in exchange) {
        return reply
          .status(400)
          .send({ error: !exchange ? "No assistant response found." : exchange.error });
      }

      const selected = selectWriterVariant({
        metadata: parseMetadata(exchange.responseMessage.metadataJson),
        variantId: bodyResult.data.variantId
      });

      if (!selected) {
        return reply.status(400).send({ error: "Variant not found on latest assistant response." });
      }

      await db
        .update(chatMessages)
        .set({
          role: selected.selectedVariant.role,
          speakerId: selected.selectedVariant.speakerId,
          content: selected.selectedVariant.content,
          metadataJson: stringifyMetadata({
            ...selected.metadata,
            source: "writer-control",
            writerControl: {
              kind: "select-variant",
              originMessageId: exchange.responseMessage.id,
              status: "applied"
            }
          })
        })
        .where(eq(chatMessages.id, exchange.responseMessage.id));

      if (exchange.responseMessage.turnNumber !== null) {
        await db
          .update(turnHistory)
          .set({
            playerInput: exchange.userMessage.content,
            narration: selected.selectedVariant.content
          })
          .where(
            and(
              eq(turnHistory.campaignId, campaignId),
              eq(turnHistory.turnNumber, exchange.responseMessage.turnNumber)
            )
          );
      }

      return reply.status(200).send({
        responseMessageId: exchange.responseMessage.id,
        selectedVariantId: selected.selectedVariant.id,
        selectedVariantIndex: selected.selectedVariantIndex,
        variantCount: selected.variantCount,
        replyRole: selected.selectedVariant.role,
        replySpeakerId: selected.selectedVariant.speakerId,
        narration: selected.selectedVariant.content
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to select response variant." });
    }
  });

  app.post("/campaigns/:id/writer/branch", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const campaignId = paramsResult.data.id;

    try {
      await db.insert(chatMessages).values({
        id: crypto.randomUUID(),
        campaignId,
        turnNumber: null,
        role: "system",
        speakerId: null,
        content:
          "Branching is deferred in v1. Retry and Edit are available for conversation-safe last exchanges.",
        metadataJson: stringifyMetadata({
          source: "writer-control",
          writerControl: {
            kind: "branch",
            status: "deferred"
          }
        }),
        createdAt: new Date().toISOString()
      });

      return reply.status(200).send({
        deferred: true,
        message: "Branching is deferred in v1."
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to create branch stub." });
    }
  });
};
