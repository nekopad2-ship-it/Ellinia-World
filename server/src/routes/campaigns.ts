import { and, desc, eq, sql } from "drizzle-orm";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  campaignIdParamSchema,
  createCharacterCardBodySchema,
  createCampaignBodySchema,
  setActiveCharacterBodySchema,
  updateCampaignBodySchema
} from "@ellinia/shared";
import { db } from "../db/client.js";
import {
  campaignActiveCharacter,
  campaignMemorySummary,
  campaigns,
  characterCards,
  chatMessages,
  classTemplates,
  companionState,
  inventoryItems,
  itemTemplates,
  locations,
  npcTemplates,
  personaProfiles,
  playerState,
  questProgress,
  promptPresets,
  recipeTemplates,
  sceneState,
  turnHistory,
  unlockedSkills
} from "../db/schema.js";
import {
  buildAvailableActions,
  derivePhase,
  hasHumanoidCombatTarget,
  serializeAvailableActions
} from "../engine/phase.js";

type StartingStats = {
  hpMax: number;
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
};

const baseStats = {
  strength: 10,
  dexterity: 10,
  constitution: 10,
  intelligence: 10,
  wisdom: 10,
  charisma: 10
};

const personaPatchSchema = z.object({
  name: z.string().min(1).optional(),
  personality: z.string().optional(),
  description: z.string().optional(),
  scenario: z.string().optional(),
  backstory: z.string().optional(),
  classId: z.string().optional()
});

const favouritePatchSchema = z.object({
  starred: z.boolean()
});

const activePresetPatchSchema = z
  .object({
    activePresetId: z.string().trim().min(1).nullable().optional(),
    active_preset_id: z.string().trim().min(1).nullable().optional()
  })
  .strict();

const characterCardParamSchema = z.object({
  cardId: z.string().min(1)
});
const characterCardIdParamSchema = z.object({
  id: z.string().min(1)
});
const canonicalPortraitPathPattern = /^\/uploads\/portraits\/[A-Za-z0-9._-]+$/;

type CharacterCardRow = {
  id: string;
  name: string;
  libraryLabel: string | null;
  personality: string;
  description: string;
  scenario: string;
  backstory: string;
  classId: string;
  first_message: string;
  example_messages: string;
  portraitPath: string | null;
  sourceType: string;
  createdAt: string;
  updatedAt: string;
};

type PersonaRow = {
  id: string;
  name: string;
  personality: string;
  description: string;
  scenario: string;
  backstory: string;
  classId: string;
  createdAt: string;
  updatedAt: string;
};

const characterCardSelect = {
  id: characterCards.id,
  name: characterCards.name,
  libraryLabel: characterCards.libraryLabel,
  personality: characterCards.personality,
  description: characterCards.description,
  scenario: characterCards.scenario,
  backstory: characterCards.backstory,
  classId: characterCards.classId,
  first_message: characterCards.firstMessage,
  example_messages: characterCards.exampleMessages,
  portraitPath: characterCards.portraitPath,
  sourceType: characterCards.sourceType,
  createdAt: characterCards.createdAt,
  updatedAt: characterCards.updatedAt
} as const;

const personaProfileSelect = {
  id: personaProfiles.id,
  name: personaProfiles.name,
  personality: personaProfiles.personality,
  description: personaProfiles.description,
  scenario: personaProfiles.scenario,
  backstory: personaProfiles.backstory,
  classId: personaProfiles.classId,
  createdAt: personaProfiles.createdAt,
  updatedAt: personaProfiles.updatedAt
} as const;

function normalizeExampleMessages(value: string | null | undefined): string {
  return value ?? "";
}

function normalizeLibraryLabel(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toCharacterCardResponse(row: CharacterCardRow) {
  return {
    ...row,
    example_messages: normalizeExampleMessages(row.example_messages)
  };
}

function extensionFromMime(mimeType?: string | null): "jpg" | "png" | "webp" | null {
  if (!mimeType) return null;
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") return "jpg";
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return null;
}

function validatePortraitPathInput(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "portraitPath cannot be empty.";
  }
  if (trimmed.length > 255) {
    return "portraitPath is too long.";
  }
  if (trimmed.startsWith("data:") || trimmed.includes("base64,")) {
    return "Inline/base64 portrait payloads are not allowed. Upload using POST /character-cards/:id/portrait.";
  }
  if (!canonicalPortraitPathPattern.test(trimmed)) {
    return "portraitPath must be a canonical upload reference (e.g. /uploads/portraits/character-<id>.png).";
  }
  return null;
}

function isPayloadTooLargeError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  return (
    code === "FST_ERR_CTP_BODY_TOO_LARGE" ||
    code === "FST_REQ_FILE_TOO_LARGE" ||
    code === "FST_FILES_LIMIT"
  );
}

function deriveStartingStats(primaryAttackStat: string): StartingStats {
  const stats: StartingStats = {
    hpMax: 30,
    ...baseStats
  };

  if (primaryAttackStat === "str") stats.strength = 12;
  if (primaryAttackStat === "dex") stats.dexterity = 12;
  if (primaryAttackStat === "int") stats.intelligence = 12;
  if (primaryAttackStat === "wis") stats.wisdom = 12;
  if (primaryAttackStat === "none") stats.charisma = 12;

  stats.constitution = 11;
  return stats;
}

function parseCraftingStations(value: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(value ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.map((entry) => String(entry)) : [];
  } catch {
    return [];
  }
}

export const campaignsRoute: FastifyPluginAsync = async (app) => {
  app.post("/campaigns", async (request, reply) => {
    const bodyResult = createCampaignBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    try {
      const body = bodyResult.data;
      const [character] = await db
        .select(characterCardSelect)
        .from(characterCards)
        .where(eq(characterCards.id, body.characterCardId))
        .limit(1);
      if (!character) {
        return reply.status(404).send({ error: "Character card not found." });
      }

      let selectedPersona: PersonaRow | null = null;
      if (body.personaId) {
        const [persona] = await db
          .select(personaProfileSelect)
          .from(personaProfiles)
          .where(eq(personaProfiles.id, body.personaId))
          .limit(1);
        if (!persona) {
          return reply.status(404).send({ error: "Persona profile not found." });
        }
        selectedPersona = persona;
      }

      if (body.activePresetId) {
        const [preset] = await db
          .select({ id: promptPresets.id })
          .from(promptPresets)
          .where(eq(promptPresets.id, body.activePresetId))
          .limit(1);
        if (!preset) {
          return reply.status(404).send({ error: "Prompt preset not found." });
        }
      }

      const seededClassId = selectedPersona?.classId ?? character.classId;
      const [classRow] = await db
        .select()
        .from(classTemplates)
        .where(eq(classTemplates.id, seededClassId))
        .limit(1);
      if (!classRow) {
        return reply.status(404).send({ error: "Class not found." });
      }

      const starterLocation = await db
        .select()
        .from(locations)
        .where(eq(locations.id, "henesys-town"))
        .limit(1);

      if (!starterLocation[0]) {
        return reply
          .status(404)
          .send({ error: "Starter location henesys-town not found." });
      }

      const campaignId = crypto.randomUUID();
      const playerStateId = crypto.randomUUID();
      const sceneStateId = crypto.randomUUID();
      const stats = deriveStartingStats(classRow.primaryAttackStat);
      const classId = classRow.id;
      const starterCraftingStations = parseCraftingStations(starterLocation[0].craftingStations);
      const starterPhase = derivePhase({
        inCombat: false,
        locationIsSafe: starterLocation[0].isSafe
      });
      const starterAvailableActions = buildAvailableActions({
        phase: starterPhase,
        inCombat: false,
        locationIsSafe: starterLocation[0].isSafe,
        restEligible: starterLocation[0].restEligible,
        craftingStations: starterCraftingStations,
        hasHumanoidCombatTarget: false,
        companionNameInScene: null
      });
      const starterTalkActionLabel =
        starterAvailableActions.find((entry) => entry.id === "talk")?.label ?? "Speak";

      const starterLoadout: Record<
        string,
        Array<{ itemTemplateId: string; isEquipped: boolean; quantity: number }>
      > = {
        fighter: [
          { itemTemplateId: "iron-sword", isEquipped: true, quantity: 1 },
          { itemTemplateId: "leather-armor", isEquipped: true, quantity: 1 }
        ],
        rogue: [
          { itemTemplateId: "bronze-dagger", isEquipped: true, quantity: 1 },
          { itemTemplateId: "leather-armor", isEquipped: true, quantity: 1 }
        ],
        wizard: [{ itemTemplateId: "wooden-staff", isEquipped: true, quantity: 1 }],
        cleric: [{ itemTemplateId: "wooden-staff", isEquipped: true, quantity: 1 }],
        merchant: [{ itemTemplateId: "bronze-dagger", isEquipped: false, quantity: 1 }],
        blacksmith: [{ itemTemplateId: "bronze-dagger", isEquipped: false, quantity: 1 }],
        alchemist: [{ itemTemplateId: "wooden-staff", isEquipped: false, quantity: 1 }]
      };

      await db.transaction(async (tx) => {
        await tx.insert(campaigns).values({
          id: campaignId,
          name: body.name,
          characterCardId: character.id,
          personaId: selectedPersona?.id ?? null,
          activePresetId: body.activePresetId ?? null,
          starred: false
        });

        await tx.insert(playerState).values({
          id: playerStateId,
          campaignId,
          name: selectedPersona?.name ?? "Player",
          classId: classRow.id,
          personality: selectedPersona?.personality ?? "Reserved and attentive.",
          description:
            selectedPersona?.description ??
            "A traveler at the edge of an unfamiliar road.",
          scenario:
            selectedPersona?.scenario ??
            `A new roleplay thread begins with ${character.name}.`,
          backstory:
            selectedPersona?.backstory ??
            "Your life before this chapter is known only in fragments.",
          hpCurrent: stats.hpMax,
          hpMax: stats.hpMax,
          level: 1,
          xpCurrent: 0,
          xpToNextLevel: 100,
          strength: stats.strength,
          dexterity: stats.dexterity,
          constitution: stats.constitution,
          intelligence: stats.intelligence,
          wisdom: stats.wisdom,
          charisma: stats.charisma,
          currentLocationId: starterLocation[0].id,
          gold: 0
        });

        await tx
          .insert(campaignActiveCharacter)
          .values({
            campaignId,
            characterCardId: character.id
          })
          .onConflictDoUpdate({
            target: campaignActiveCharacter.campaignId,
            set: {
              characterCardId: character.id,
              updatedAt: sql`CURRENT_TIMESTAMP`
            }
          });

        await tx.insert(sceneState).values({
          id: sceneStateId,
          campaignId,
          locationId: starterLocation[0].id,
          activeEnemiesJson: "[]",
          sceneDescription: "You arrive in Henesys Town.",
          inCombat: false,
          phase: starterPhase,
          availableActionsJson: serializeAvailableActions(starterAvailableActions),
          talkActionLabel: starterTalkActionLabel
        });

        const classStarterItems = starterLoadout[classId] ?? [];
        const alwaysStarterItems = [
          { itemTemplateId: "healing-potion", isEquipped: false, quantity: 2 }
        ];

        const inventoryRows = [...classStarterItems, ...alwaysStarterItems].map((item) => ({
          id: crypto.randomUUID(),
          campaignId,
          itemTemplateId: item.itemTemplateId,
          quantity: item.quantity,
          isEquipped: item.isEquipped
        }));

        if (inventoryRows.length > 0) {
          await tx.insert(inventoryItems).values(inventoryRows);
        }
      });

      return reply.status(201).send({ id: campaignId });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to create campaign." });
    }
  });

  app.get("/character-cards", async (_, reply) => {
    try {
      const cards = await db
        .select(characterCardSelect)
        .from(characterCards)
        .orderBy(desc(characterCards.updatedAt), desc(characterCards.createdAt));

      return reply.status(200).send(cards.map((card) => toCharacterCardResponse(card)));
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load character cards." });
    }
  });

  app.post("/character-cards", async (request, reply) => {
    const bodyResult = createCharacterCardBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    try {
      const body = bodyResult.data;
      const portraitPathError = validatePortraitPathInput(body.portraitPath);
      if (portraitPathError) {
        return reply.status(400).send({ error: portraitPathError });
      }

      const [classRow] = await db
        .select({ id: classTemplates.id })
        .from(classTemplates)
        .where(eq(classTemplates.id, body.classId))
        .limit(1);
      if (!classRow) {
        return reply.status(404).send({ error: "Class not found." });
      }

      const cardId = crypto.randomUUID();
      await db.insert(characterCards).values({
        id: cardId,
        name: body.name,
        libraryLabel: normalizeLibraryLabel(body.libraryLabel),
        personality: body.personality,
        description: body.description,
        scenario: body.scenario,
        backstory: body.backstory,
        firstMessage: body.first_message,
        exampleMessages: normalizeExampleMessages(body.example_messages),
        classId: body.classId,
        portraitPath: body.portraitPath ?? null,
        sourceType: "user-created"
      });

      const [created] = await db
        .select(characterCardSelect)
        .from(characterCards)
        .where(eq(characterCards.id, cardId))
        .limit(1);

      if (!created) {
        return reply.status(500).send({ error: "Created character card could not be loaded." });
      }

      return reply.status(201).send(toCharacterCardResponse(created));
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to create character card." });
    }
  });

  const updateCharacterCardHandler = async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const paramsResult = characterCardIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const bodyResult = createCharacterCardBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

      const { id: cardId } = paramsResult.data;
      const body = bodyResult.data;
      const portraitPathError = validatePortraitPathInput(body.portraitPath);
      if (portraitPathError) {
        return reply.status(400).send({ error: portraitPathError });
      }

      try {
      const [existingCard] = await db
        .select({
          id: characterCards.id,
          portraitPath: characterCards.portraitPath
        })
        .from(characterCards)
        .where(eq(characterCards.id, cardId))
        .limit(1);
      if (!existingCard) {
        return reply.status(404).send({ error: "Character card not found." });
      }

      const [classRow] = await db
        .select({ id: classTemplates.id })
        .from(classTemplates)
        .where(eq(classTemplates.id, body.classId))
        .limit(1);
      if (!classRow) {
        return reply.status(404).send({ error: "Class not found." });
      }

      await db
        .update(characterCards)
        .set({
          name: body.name,
          libraryLabel: normalizeLibraryLabel(body.libraryLabel),
          personality: body.personality,
          description: body.description,
          scenario: body.scenario,
          backstory: body.backstory,
          firstMessage: body.first_message,
          exampleMessages: normalizeExampleMessages(body.example_messages),
          classId: body.classId,
          portraitPath:
            body.portraitPath === undefined ? existingCard.portraitPath : body.portraitPath,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(characterCards.id, cardId));

      const [updated] = await db
        .select(characterCardSelect)
        .from(characterCards)
        .where(eq(characterCards.id, cardId))
        .limit(1);
      if (!updated) {
        return reply.status(404).send({ error: "Character card not found." });
      }

      return reply.status(200).send(toCharacterCardResponse(updated));
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to update character card." });
    }
  };

  app.put("/character-cards/:id", updateCharacterCardHandler);
  app.put("/api/character-cards/:id", updateCharacterCardHandler);

  const uploadCharacterCardPortraitHandler = async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const paramsResult = characterCardIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id: cardId } = paramsResult.data;

    try {
      const [existingCard] = await db
        .select({ id: characterCards.id })
        .from(characterCards)
        .where(eq(characterCards.id, cardId))
        .limit(1);
      if (!existingCard) {
        return reply.status(404).send({ error: "Character card not found." });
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
      const filename = `character-${cardId}.${ext}`;
      const absolutePath = path.join(uploadsDir, filename);
      const portraitPath = `/uploads/portraits/${filename}`;
      await writeFile(absolutePath, bytes);

      await db
        .update(characterCards)
        .set({
          portraitPath,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(characterCards.id, cardId));

      return reply.status(200).send({ portraitUrl: portraitPath });
    } catch (error) {
      if (isPayloadTooLargeError(error)) {
        return reply.status(413).send({
          code: "payload_too_large",
          error: "Upload exceeds the 8MB limit."
        });
      }
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to upload character portrait." });
    }
  };

  app.post("/character-cards/:id/portrait", uploadCharacterCardPortraitHandler);
  app.post("/api/character-cards/:id/portrait", uploadCharacterCardPortraitHandler);

  app.delete("/character-cards/:cardId", async (request, reply) => {
    const paramsResult = characterCardParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { cardId } = paramsResult.data;

    try {
      const [existingCard] = await db
        .select({ id: characterCards.id })
        .from(characterCards)
        .where(eq(characterCards.id, cardId))
        .limit(1);
      if (!existingCard) {
        return reply.status(404).send({ error: "Character card not found." });
      }

      const [linkedCampaignCount] = await db
        .select({ count: sql<number>`count(*)` })
        .from(campaigns)
        .where(eq(campaigns.characterCardId, cardId));
      if ((linkedCampaignCount?.count ?? 0) > 0) {
        return reply.status(409).send({
          error: "Character card is attached to one or more campaigns and cannot be deleted."
        });
      }

      await db.transaction(async (tx) => {
        await tx
          .delete(campaignActiveCharacter)
          .where(eq(campaignActiveCharacter.characterCardId, cardId));
        await tx.delete(characterCards).where(eq(characterCards.id, cardId));
      });

      return reply.status(200).send({
        success: true
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to delete character card." });
    }
  });

  app.patch("/campaigns/:id/active-character", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = setActiveCharacterBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const { id: campaignId } = paramsResult.data;
    const { characterCardId } = bodyResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      if (characterCardId === null) {
        return reply.status(400).send({
          code: "campaign_character_required",
          error: "Campaign character is required. Narrator-only remains a reply mode."
        });
      }

      const [card] = await db
        .select(characterCardSelect)
        .from(characterCards)
        .where(eq(characterCards.id, characterCardId))
        .limit(1);
      if (!card) {
        return reply.status(404).send({ error: "Character card not found." });
      }

      await db.transaction(async (tx) => {
        await tx
          .update(campaigns)
          .set({
            characterCardId,
            updatedAt: sql`CURRENT_TIMESTAMP`
          })
          .where(eq(campaigns.id, campaignId));
        await tx
          .insert(campaignActiveCharacter)
          .values({
            campaignId,
            characterCardId
          })
          .onConflictDoUpdate({
            target: campaignActiveCharacter.campaignId,
            set: {
              characterCardId,
              updatedAt: sql`CURRENT_TIMESTAMP`
            }
          });
      });

      return reply.status(200).send({
        campaignId,
        activeCharacter: {
          campaignId,
          characterCardId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          characterCard: toCharacterCardResponse(card)
        },
        deprecated: true,
        deprecationMessage:
          "PATCH /campaigns/:id/active-character is deprecated. Use PATCH /campaigns/:id with characterCardId."
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to set active character." });
    }
  });

  app.get("/campaigns/:id/chat-messages", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id: campaignId } = paramsResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const messages = await db
        .select({
          id: chatMessages.id,
          campaignId: chatMessages.campaignId,
          turnNumber: chatMessages.turnNumber,
          role: chatMessages.role,
          speakerId: chatMessages.speakerId,
          content: chatMessages.content,
          metadataJson: chatMessages.metadataJson,
          createdAt: chatMessages.createdAt
        })
        .from(chatMessages)
        .where(eq(chatMessages.campaignId, campaignId))
        .orderBy(chatMessages.createdAt, chatMessages.id);

      return reply.status(200).send(messages);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to load chat messages." });
    }
  });

  app.get("/campaigns", async (_, reply) => {
    try {
      const list = await db
        .select({
          id: campaigns.id,
          name: campaigns.name,
          createdAt: campaigns.createdAt,
          updatedAt: campaigns.updatedAt,
          starred: sql<boolean>`coalesce(${campaigns.starred}, 0)`,
          level: playerState.level,
          locationName: locations.name,
          characterCardId: campaigns.characterCardId,
          personaId: campaigns.personaId,
          activePresetId: campaigns.activePresetId,
          characterName: characterCards.name,
          characterLibraryLabel: characterCards.libraryLabel,
          personaName: personaProfiles.name,
          presetName: promptPresets.name
        })
        .from(campaigns)
        .leftJoin(playerState, eq(playerState.campaignId, campaigns.id))
        .leftJoin(sceneState, eq(sceneState.campaignId, campaigns.id))
        .leftJoin(locations, eq(locations.id, sceneState.locationId))
        .leftJoin(characterCards, eq(characterCards.id, campaigns.characterCardId))
        .leftJoin(personaProfiles, eq(personaProfiles.id, campaigns.personaId))
        .leftJoin(promptPresets, eq(promptPresets.id, campaigns.activePresetId))
        .orderBy(desc(campaigns.starred), desc(campaigns.createdAt));

      return reply.status(200).send(list);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load campaigns." });
    }
  });

  app.get("/campaigns/:id", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id } = paramsResult.data;

    try {
      const [campaign] = await db
        .select()
        .from(campaigns)
        .where(eq(campaigns.id, id))
        .limit(1);

      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const [
        player,
        inventory,
        skills,
        quests,
        companions,
        companionTemplates,
        scene,
        turns,
        campaignCharacterRow,
        campaignPersonaRow,
        campaignPresetRow,
        transcriptMessages
      ] = await Promise.all([
        db
          .select()
          .from(playerState)
          .where(eq(playerState.campaignId, id))
          .limit(1),
        db.select().from(inventoryItems).where(eq(inventoryItems.campaignId, id)),
        db.select().from(unlockedSkills).where(eq(unlockedSkills.campaignId, id)),
        db.select().from(questProgress).where(eq(questProgress.campaignId, id)),
        db
          .select({
            id: companionState.id,
            campaignId: companionState.campaignId,
            npcTemplateId: companionState.npcTemplateId,
            isActive: companionState.isActive,
            hpCurrent: companionState.hpCurrent,
            hpMax: companionState.hpMax,
            portraitPath: companionState.portraitPath,
            relationshipValue: companionState.relationshipValue,
            npcName: npcTemplates.name,
            npcPersonality: npcTemplates.personality,
            classId: npcTemplates.classId
          })
          .from(companionState)
          .innerJoin(npcTemplates, eq(companionState.npcTemplateId, npcTemplates.id))
          .where(eq(companionState.campaignId, id)),
        db
          .select({
            id: npcTemplates.id,
            name: npcTemplates.name,
            description: npcTemplates.description,
            personality: npcTemplates.personality,
            classId: npcTemplates.classId,
            hp: npcTemplates.hp,
            ac: npcTemplates.ac
          })
          .from(npcTemplates)
          .where(eq(npcTemplates.isCompanion, true)),
        db
          .select()
          .from(sceneState)
          .where(eq(sceneState.campaignId, id))
          .limit(1),
        db
          .select({
            id: turnHistory.id,
            turnNumber: turnHistory.turnNumber,
            playerInput: turnHistory.playerInput,
            narration: turnHistory.narration,
            resolvedResultJson: turnHistory.resolvedResultJson
          })
          .from(turnHistory)
          .where(eq(turnHistory.campaignId, id))
          .orderBy(turnHistory.turnNumber),
        campaign.characterCardId
          ? db
              .select(characterCardSelect)
              .from(characterCards)
              .where(eq(characterCards.id, campaign.characterCardId))
              .limit(1)
          : Promise.resolve([]),
        campaign.personaId
          ? db
              .select(personaProfileSelect)
              .from(personaProfiles)
              .where(eq(personaProfiles.id, campaign.personaId))
              .limit(1)
          : Promise.resolve([]),
        campaign.activePresetId
          ? db
              .select({
                id: promptPresets.id,
                name: promptPresets.name,
                system_prompt: promptPresets.systemPrompt,
                instruction_format: promptPresets.instructionFormat,
                is_default: promptPresets.isDefault,
                created_at: promptPresets.createdAt,
                updated_at: promptPresets.updatedAt
              })
              .from(promptPresets)
              .where(eq(promptPresets.id, campaign.activePresetId))
              .limit(1)
          : Promise.resolve([]),
        db
          .select({
            id: chatMessages.id,
            campaignId: chatMessages.campaignId,
            turnNumber: chatMessages.turnNumber,
            role: chatMessages.role,
            speakerId: chatMessages.speakerId,
            content: chatMessages.content,
            metadataJson: chatMessages.metadataJson,
            createdAt: chatMessages.createdAt
          })
          .from(chatMessages)
          .where(eq(chatMessages.campaignId, id))
          .orderBy(chatMessages.createdAt, chatMessages.id)
      ]);

      const [location] =
        scene[0] !== undefined
          ? await db
              .select({
                id: locations.id,
                name: locations.name,
                isSafe: locations.isSafe,
                restEligible: locations.restEligible,
                craftingStations: locations.craftingStations
              })
              .from(locations)
              .where(eq(locations.id, scene[0].locationId))
              .limit(1)
          : [];
      const resolvedPhase =
        scene[0] !== undefined
          ? scene[0].phase ??
            derivePhase({
              inCombat: scene[0].inCombat,
              locationIsSafe: location?.isSafe ?? false
            })
          : derivePhase({
              inCombat: false,
              locationIsSafe: false
            });
      const availableActions =
        scene[0] !== undefined
          ? buildAvailableActions({
              phase: resolvedPhase,
              inCombat: scene[0].inCombat,
              locationIsSafe: location?.isSafe ?? false,
              restEligible: location?.restEligible ?? false,
              craftingStations: parseCraftingStations(location?.craftingStations),
              hasHumanoidCombatTarget: hasHumanoidCombatTarget(scene[0].activeEnemiesJson),
              companionNameInScene:
                companions.find((entry) => entry.isActive)?.npcName ?? null
            })
          : [];
      const talkActionLabel =
        availableActions.find((entry) => entry.id === "talk")?.label ?? "Talk";

      const sceneWithLocation =
        scene[0] === undefined
          ? null
          : {
              ...scene[0],
              locationName: location?.name ?? scene[0].locationId,
              locationIsSafe: location?.isSafe ?? false,
              locationRestEligible: location?.restEligible ?? false,
              locationCraftingStations: parseCraftingStations(location?.craftingStations),
              phase: resolvedPhase,
              availableActionsJson: serializeAvailableActions(availableActions),
              talkActionLabel
            };

      return reply.status(200).send({
        campaign: {
          ...campaign,
          characterCardId: campaign.characterCardId ?? null,
          personaId: campaign.personaId ?? null,
          activePresetId: campaign.activePresetId ?? null
        },
        active_preset_id: campaign.activePresetId ?? null,
        phase: resolvedPhase,
        available_actions: availableActions,
        talk_action_label: talkActionLabel,
        playerState: player[0] ?? null,
        inventoryItems: inventory,
        unlockedSkills: skills,
        questProgress: quests,
        companionState: companions,
        companionTemplates,
        sceneState: sceneWithLocation,
        turnHistory: turns,
        characterCardId: campaign.characterCardId ?? null,
        personaId: campaign.personaId ?? null,
        activePresetId: campaign.activePresetId ?? null,
        characterCard: campaignCharacterRow[0]
          ? toCharacterCardResponse(campaignCharacterRow[0])
          : null,
        persona: campaignPersonaRow[0] ?? null,
        activePreset: campaignPresetRow[0] ?? null,
        campaign_character_required: campaign.characterCardId == null,
        chatMessages: transcriptMessages
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to load campaign state." });
    }
  });

  app.patch("/campaigns/:id", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = updateCampaignBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const normalizedActivePresetId =
      bodyResult.data.activePresetId !== undefined
        ? bodyResult.data.activePresetId
        : (bodyResult.data.active_preset_id ?? undefined);

    const patch = {
      name: bodyResult.data.name,
      characterCardId: bodyResult.data.characterCardId,
      personaId: bodyResult.data.personaId,
      activePresetId: normalizedActivePresetId
    };

    if (
      patch.name === undefined &&
      patch.characterCardId === undefined &&
      patch.personaId === undefined &&
      patch.activePresetId === undefined
    ) {
      return reply.status(400).send({ error: "Patch body cannot be empty." });
    }

    const campaignId = paramsResult.data.id;
    try {
      const [existingCampaign] = await db
        .select({
          id: campaigns.id,
          name: campaigns.name,
          characterCardId: campaigns.characterCardId,
          personaId: campaigns.personaId,
          activePresetId: campaigns.activePresetId
        })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!existingCampaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const isCharacterRepairUpdate =
        existingCampaign.characterCardId == null && patch.characterCardId === undefined;
      const hasNonNameMutation =
        patch.personaId !== undefined || patch.activePresetId !== undefined;
      if (isCharacterRepairUpdate && hasNonNameMutation) {
        return reply.status(409).send({
          code: "campaign_character_repair_required",
          error:
            "This campaign is missing its thread character. Reattach characterCardId before updating persona or preset."
        });
      }

      if (patch.characterCardId !== undefined) {
        if (patch.characterCardId === null) {
          return reply.status(400).send({
            code: "campaign_character_required",
            error:
              "Campaign character is required. Narrator-only remains a reply mode, not campaign identity."
          });
        }
        const [character] = await db
          .select({ id: characterCards.id })
          .from(characterCards)
          .where(eq(characterCards.id, patch.characterCardId))
          .limit(1);
        if (!character) {
          return reply.status(404).send({ error: "Character card not found." });
        }
      }

      if (patch.personaId !== undefined && patch.personaId !== null) {
        const [persona] = await db
          .select({ id: personaProfiles.id })
          .from(personaProfiles)
          .where(eq(personaProfiles.id, patch.personaId))
          .limit(1);
        if (!persona) {
          return reply.status(404).send({ error: "Persona profile not found." });
        }
      }

      if (patch.activePresetId !== undefined && patch.activePresetId !== null) {
        const [preset] = await db
          .select({ id: promptPresets.id })
          .from(promptPresets)
          .where(eq(promptPresets.id, patch.activePresetId))
          .limit(1);
        if (!preset) {
          return reply.status(404).send({ error: "Prompt preset not found." });
        }
      }

      const nextCharacterCardId =
        patch.characterCardId !== undefined
          ? patch.characterCardId
          : existingCampaign.characterCardId;

      await db.transaction(async (tx) => {
        await tx
          .update(campaigns)
          .set({
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.characterCardId !== undefined
              ? { characterCardId: patch.characterCardId }
              : {}),
            ...(patch.personaId !== undefined ? { personaId: patch.personaId } : {}),
            ...(patch.activePresetId !== undefined
              ? { activePresetId: patch.activePresetId }
              : {}),
            updatedAt: sql`CURRENT_TIMESTAMP`
          })
          .where(eq(campaigns.id, campaignId));

        if (nextCharacterCardId) {
          await tx
            .insert(campaignActiveCharacter)
            .values({
              campaignId,
              characterCardId: nextCharacterCardId
            })
            .onConflictDoUpdate({
              target: campaignActiveCharacter.campaignId,
              set: {
                characterCardId: nextCharacterCardId,
                updatedAt: sql`CURRENT_TIMESTAMP`
              }
            });
        } else {
          await tx
            .delete(campaignActiveCharacter)
            .where(eq(campaignActiveCharacter.campaignId, campaignId));
        }
      });

      const [updatedCampaign] = await db
        .select()
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!updatedCampaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const [character] =
        updatedCampaign.characterCardId == null
          ? []
          : await db
              .select(characterCardSelect)
              .from(characterCards)
              .where(eq(characterCards.id, updatedCampaign.characterCardId))
              .limit(1);
      const [persona] =
        updatedCampaign.personaId == null
          ? []
          : await db
              .select(personaProfileSelect)
              .from(personaProfiles)
              .where(eq(personaProfiles.id, updatedCampaign.personaId))
              .limit(1);
      const [activePreset] =
        updatedCampaign.activePresetId == null
          ? []
          : await db
              .select({
                id: promptPresets.id,
                name: promptPresets.name,
                system_prompt: promptPresets.systemPrompt,
                instruction_format: promptPresets.instructionFormat,
                is_default: promptPresets.isDefault,
                created_at: promptPresets.createdAt,
                updated_at: promptPresets.updatedAt
              })
              .from(promptPresets)
              .where(eq(promptPresets.id, updatedCampaign.activePresetId))
              .limit(1);

      return reply.status(200).send({
        campaign: {
          ...updatedCampaign,
          characterCardId: updatedCampaign.characterCardId ?? null,
          personaId: updatedCampaign.personaId ?? null,
          activePresetId: updatedCampaign.activePresetId ?? null
        },
        characterCard: character ? toCharacterCardResponse(character) : null,
        persona: persona ?? null,
        activePreset: activePreset ?? null
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to update campaign." });
    }
  });

  app.patch("/campaigns/:id/active-preset", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = activePresetPatchSchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const { id } = paramsResult.data;
    const requestedPresetId =
      bodyResult.data.activePresetId !== undefined
        ? bodyResult.data.activePresetId
        : (bodyResult.data.active_preset_id ?? undefined);
    if (requestedPresetId === undefined) {
      return reply.status(400).send({ error: "activePresetId is required." });
    }

    try {
      const [campaign] = await db
        .select({ id: campaigns.id, characterCardId: campaigns.characterCardId })
        .from(campaigns)
        .where(eq(campaigns.id, id))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }
      if (campaign.characterCardId == null) {
        return reply.status(409).send({
          code: "campaign_character_repair_required",
          error:
            "This campaign is missing its thread character. Reattach characterCardId before updating preset."
        });
      }

      if (requestedPresetId !== null) {
        const [preset] = await db
          .select({ id: promptPresets.id })
          .from(promptPresets)
          .where(eq(promptPresets.id, requestedPresetId))
          .limit(1);
        if (!preset) {
          return reply.status(404).send({ error: "Prompt preset not found." });
        }
      }

      await db
        .update(campaigns)
        .set({
          activePresetId: requestedPresetId,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(campaigns.id, id));

      return reply.status(200).send({
        campaignId: id,
        active_preset_id: requestedPresetId,
        deprecated: true,
        deprecationMessage:
          "PATCH /campaigns/:id/active-preset is deprecated. Use PATCH /campaigns/:id with activePresetId."
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to update campaign preset." });
    }
  });

  app.patch("/campaigns/:id/persona", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const bodyResult = personaPatchSchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const { id: campaignId } = paramsResult.data;
    const patch = bodyResult.data;

    try {
      const [campaign] = await db
        .select({
          id: campaigns.id,
          personaId: campaigns.personaId,
          characterCardId: campaigns.characterCardId
        })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }
      if (campaign.characterCardId == null) {
        return reply.status(409).send({
          code: "campaign_character_repair_required",
          error:
            "This campaign is missing its thread character. Reattach characterCardId before editing persona."
        });
      }

      if (patch.classId) {
        const [classRow] = await db
          .select({ id: classTemplates.id })
          .from(classTemplates)
          .where(eq(classTemplates.id, patch.classId))
          .limit(1);
        if (!classRow) {
          return reply.status(404).send({ error: "Class not found." });
        }
      }

      let personaId = campaign.personaId ?? null;
      if (personaId) {
        await db
          .update(personaProfiles)
          .set({
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.personality !== undefined ? { personality: patch.personality } : {}),
            ...(patch.description !== undefined ? { description: patch.description } : {}),
            ...(patch.scenario !== undefined ? { scenario: patch.scenario } : {}),
            ...(patch.backstory !== undefined ? { backstory: patch.backstory } : {}),
            ...(patch.classId !== undefined ? { classId: patch.classId } : {}),
            updatedAt: sql`CURRENT_TIMESTAMP`
          })
          .where(eq(personaProfiles.id, personaId));
      } else {
        const [player] = await db
          .select({
            name: playerState.name,
            personality: playerState.personality,
            description: playerState.description,
            scenario: playerState.scenario,
            backstory: playerState.backstory,
            classId: playerState.classId
          })
          .from(playerState)
          .where(eq(playerState.campaignId, campaignId))
          .limit(1);
        const [campaignCharacter] =
          campaign.characterCardId == null
            ? []
            : await db
                .select({ classId: characterCards.classId, name: characterCards.name })
                .from(characterCards)
                .where(eq(characterCards.id, campaign.characterCardId))
                .limit(1);

        const nextClassId =
          patch.classId ?? player?.classId ?? campaignCharacter?.classId ?? null;
        if (!nextClassId) {
          return reply.status(400).send({
            error: "Cannot attach persona without a classId."
          });
        }

        personaId = crypto.randomUUID();
        await db.insert(personaProfiles).values({
          id: personaId,
          name: patch.name ?? player?.name ?? "Player",
          personality: patch.personality ?? player?.personality ?? "Reserved and attentive.",
          description:
            patch.description ??
            player?.description ??
            "A traveler at the edge of an unfamiliar road.",
          scenario:
            patch.scenario ??
            player?.scenario ??
            `A roleplay thread with ${campaignCharacter?.name ?? "a selected character"}.`,
          backstory:
            patch.backstory ??
            player?.backstory ??
            "Your life before this chapter is known only in fragments.",
          classId: nextClassId
        });

        await db
          .update(campaigns)
          .set({
            personaId,
            updatedAt: sql`CURRENT_TIMESTAMP`
          })
          .where(eq(campaigns.id, campaignId));
      }

      const [updatedPersona] = await db
        .select(personaProfileSelect)
        .from(personaProfiles)
        .where(eq(personaProfiles.id, personaId!))
        .limit(1);
      if (!updatedPersona) {
        return reply.status(404).send({ error: "Updated persona not found." });
      }

      return reply.status(200).send({
        persona: updatedPersona,
        campaignId,
        deprecated: true,
        deprecationMessage:
          "PATCH /campaigns/:id/persona is deprecated. Use /api/personas CRUD + PATCH /campaigns/:id with personaId."
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to update persona." });
    }
  });

  app.post("/campaigns/:id/portrait", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id } = paramsResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, id))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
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
      const filename = `campaign-${id}.${ext}`;
      const absolutePath = path.join(uploadsDir, filename);
      const portraitPath = `/uploads/portraits/${filename}`;
      await writeFile(absolutePath, bytes);

      await db
        .update(playerState)
        .set({ portraitPath })
        .where(eq(playerState.campaignId, id));

      return reply.status(200).send({ portraitUrl: portraitPath });
    } catch (error) {
      if (isPayloadTooLargeError(error)) {
        return reply.status(413).send({
          code: "payload_too_large",
          error: "Upload exceeds the 8MB limit."
        });
      }
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to upload portrait." });
    }
  });

  app.patch("/campaigns/:id/favourite", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = favouritePatchSchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const { id } = paramsResult.data;
    const { starred } = bodyResult.data;

    try {
      const [campaign] = await db
        .select()
        .from(campaigns)
        .where(eq(campaigns.id, id))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      await db.update(campaigns).set({ starred }).where(eq(campaigns.id, id));
      const [updated] = await db
        .select()
        .from(campaigns)
        .where(eq(campaigns.id, id))
        .limit(1);

      return reply.status(200).send(updated);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to update campaign favourite." });
    }
  });

  app.delete("/campaigns/:id", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id } = paramsResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, id))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      await db.transaction(async (tx) => {
        await tx.delete(chatMessages).where(eq(chatMessages.campaignId, id));
        await tx
          .delete(campaignActiveCharacter)
          .where(eq(campaignActiveCharacter.campaignId, id));
        await tx
          .delete(campaignMemorySummary)
          .where(eq(campaignMemorySummary.campaignId, id));
        await tx.delete(turnHistory).where(eq(turnHistory.campaignId, id));
        await tx.delete(companionState).where(eq(companionState.campaignId, id));
        await tx.delete(unlockedSkills).where(eq(unlockedSkills.campaignId, id));
        await tx.delete(questProgress).where(eq(questProgress.campaignId, id));
        await tx.delete(inventoryItems).where(eq(inventoryItems.campaignId, id));
        await tx.delete(sceneState).where(eq(sceneState.campaignId, id));
        await tx.delete(playerState).where(eq(playerState.campaignId, id));
        await tx.delete(campaigns).where(eq(campaigns.id, id));
      });

      return reply.status(200).send({ success: true });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to delete campaign." });
    }
  });

  app.get("/campaigns/:id/recipes", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id } = paramsResult.data;

    try {
      const [campaign] = await db
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, id))
        .limit(1);
      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const [player] = await db
        .select({ classId: playerState.classId })
        .from(playerState)
        .where(eq(playerState.campaignId, id))
        .limit(1);
      if (!player) {
        return reply.status(404).send({ error: "Player state not found." });
      }

      const rows = await db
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
          description: sql<string>`coalesce(${recipeTemplates.description}, 'A crafted item.')`
        })
        .from(recipeTemplates)
        .where(
          sql`coalesce(${recipeTemplates.requiredClassId}, ${recipeTemplates.requiredClass}) = ${player.classId}`
        );

      const hydrated = await Promise.all(
        rows.map(async (row) => {
          const [outputItem] = await db
            .select({ name: itemTemplates.name })
            .from(itemTemplates)
            .where(eq(itemTemplates.id, row.outputItemTemplateId))
            .limit(1);
          return {
            ...row,
            outputItemName: outputItem?.name ?? row.outputItemTemplateId
          };
        })
      );

      return reply.status(200).send(hydrated);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to load recipes." });
    }
  });
};
