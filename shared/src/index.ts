import { z } from "zod";

export const healthResponseSchema = z.object({
  status: z.literal("ok")
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const turnInputModeSchema = z.enum(["say", "act", "free-story"]);
export type TurnInputMode = z.infer<typeof turnInputModeSchema>;

export const turnResolvedModeSchema = z.enum(["conversation", "mechanical", "hybrid"]);
export type TurnResolvedMode = z.infer<typeof turnResolvedModeSchema>;

export const turnRouteConfidenceSchema = z.enum(["high", "medium", "low"]);
export type TurnRouteConfidence = z.infer<typeof turnRouteConfidenceSchema>;

export const turnRouteResultSchema = z.object({
  resolvedMode: turnResolvedModeSchema,
  confidence: turnRouteConfidenceSchema,
  addresseeHint: z.string().nullable().optional(),
  mechanicalIntentHint: z
    .enum([
      "attack",
      "run",
      "hide",
      "use-item",
      "use-skill",
      "equip",
      "craft",
      "talk",
      "inspect",
      "give",
      "rest",
      "travel",
      "call-for-help"
    ])
    .nullable()
    .optional(),
  reasonCodes: z.array(z.string()).default([])
});
export type TurnRouteResult = z.infer<typeof turnRouteResultSchema>;

export const playerIntentSchema = z.object({
  source: z.enum(["button", "command-word", "freeform-ai"]),
  actionType: z.enum([
    "attack",
    "run",
    "hide",
    "use-item",
    "use-skill",
    "equip",
    "craft",
    "talk",
    "inspect",
    "give",
    "rest",
    "travel",
    "call-for-help"
  ]),
  targetId: z.string().nullable(),
  itemId: z.string().nullable(),
  rawText: z.string().nullable().optional(),
  inputMode: turnInputModeSchema.optional()
});

export type PlayerIntent = z.infer<typeof playerIntentSchema>;
// CraftIntent reference:
// {
//   source: "button" | "command-word" | "freeform-ai";
//   actionType: "craft";
//   targetId: null;
//   itemId: recipe_template_id;
//   rawText?: string | null;
// }

export const resolvedChangeSchema = z
  .object({
    type: z.enum([
      "hp",
      "companion-hp",
      "item",
      "craft",
      "quest",
      "quest-complete",
      "status",
      "xp",
      "cooldown",
      "combat-end",
      "counter-attack",
      "death",
      "companion-attack",
      "companion-support",
      "companion-death"
    ])
  })
  .passthrough();

export const rollDetailsSchema = z.object({
  roll: z.number().int(),
  modifier: z.number().int(),
  total: z.number().int(),
  dc: z.number().int().nullable(),
  outcome: z.enum(["hit", "miss", "success", "failure"])
});

export const resolvedResultSchema = z.object({
  success: z.boolean(),
  rejectionReason: z.string().nullable(),
  changes: z.array(resolvedChangeSchema),
  rollDetails: rollDetailsSchema.nullable()
});

export type ResolvedResult = z.infer<typeof resolvedResultSchema>;

export const createCampaignBodySchema = z.object({
  name: z.string().min(1),
  characterCardId: z.string().min(1),
  personaId: z.string().min(1).nullable().optional(),
  activePresetId: z.string().min(1).nullable().optional()
});

export type CreateCampaignBody = z.infer<typeof createCampaignBodySchema>;

export const campaignIdParamSchema = z.object({
  id: z.string().min(1)
});

export type CampaignIdParam = z.infer<typeof campaignIdParamSchema>;

export const characterCardSourceTypeSchema = z.enum(["seeded", "user-created"]);
export type CharacterCardSourceType = z.infer<typeof characterCardSourceTypeSchema>;

export const characterCardExampleMessageSchema = z.object({
  role: z.string().min(1),
  content: z.string().min(1)
});
export type CharacterCardExampleMessage = z.infer<typeof characterCardExampleMessageSchema>;

export const characterCardSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  libraryLabel: z.string().nullable(),
  personality: z.string().min(1),
  description: z.string().min(1),
  scenario: z.string().min(1),
  backstory: z.string().min(1),
  classId: z.string().min(1),
  first_message: z.string(),
  example_messages: z.string(),
  portraitPath: z.string().nullable(),
  sourceType: characterCardSourceTypeSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1)
});
export type CharacterCard = z.infer<typeof characterCardSchema>;

export const chatMessageRoleSchema = z.enum([
  "user",
  "char",
  "narrator",
  "great-sage",
  "system"
]);
export type ChatMessageRole = z.infer<typeof chatMessageRoleSchema>;

export const assistantChatMessageRoleSchema = z.enum([
  "char",
  "narrator",
  "great-sage",
  "system"
]);
export type AssistantChatMessageRole = z.infer<typeof assistantChatMessageRoleSchema>;

export const writerVariantSchema = z.object({
  id: z.string().min(1),
  role: assistantChatMessageRoleSchema,
  speakerId: z.string().nullable(),
  content: z.string().min(1),
  createdAt: z.string().min(1),
  source: z.enum(["original", "retry", "edit"])
});
export type WriterVariant = z.infer<typeof writerVariantSchema>;

export const writerVariantGroupSchema = z.object({
  parentUserMessageId: z.string().min(1),
  selectedVariantId: z.string().min(1),
  variants: z.array(writerVariantSchema).min(1),
  archivedVariants: z.array(writerVariantSchema).optional(),
  finalizedAt: z.string().nullable().optional()
});
export type WriterVariantGroup = z.infer<typeof writerVariantGroupSchema>;

export const chatMessageMetadataSchema = z
  .object({
    source: z.enum([
      "turn",
      "companion-talk",
      "writer-control",
      "great-sage",
      "thread-sight",
      "system"
    ]),
    actionType: z.string().nullable().optional(),
    inputMode: turnInputModeSchema.nullable().optional(),
    route: turnRouteResultSchema.optional(),
    responseRole: chatMessageRoleSchema.optional(),
    responseSpeakerId: z.string().nullable().optional(),
    writerControl: z
      .object({
        kind: z.enum(["retry", "edit", "branch", "select-variant"]),
        originMessageId: z.string().nullable().optional(),
        status: z.enum(["applied", "deferred"]).optional()
      })
      .optional(),
    writerVariantGroup: writerVariantGroupSchema.optional(),
    memoryTrace: z
      .object({
        essentialsCount: z.number().int().nonnegative(),
        triggeredLoreIds: z.array(z.string()),
        canonSliceIds: z.array(z.string()),
        rollingSummaryTurn: z.number().int().nullable()
      })
      .optional()
  })
  .passthrough();
export type ChatMessageMetadata = z.infer<typeof chatMessageMetadataSchema>;

export const chatMessageSchema = z.object({
  id: z.string().min(1),
  campaignId: z.string().min(1),
  turnNumber: z.number().int().nullable(),
  role: chatMessageRoleSchema,
  speakerId: z.string().nullable(),
  content: z.string().min(1),
  metadataJson: z.string().nullable(),
  createdAt: z.string().min(1)
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const createCharacterCardBodySchema = z.object({
  name: z.string().min(1),
  libraryLabel: z.string().trim().max(80).nullable().optional(),
  personality: z.string().min(1),
  description: z.string().min(1),
  scenario: z.string().min(1),
  backstory: z.string().min(1),
  classId: z.string().min(1),
  first_message: z.string().default(""),
  example_messages: z.preprocess((value) => value ?? "", z.string()),
  portraitPath: z.string().nullable().optional()
});
export type CreateCharacterCardBody = z.infer<typeof createCharacterCardBodySchema>;

export const setActiveCharacterBodySchema = z.object({
  characterCardId: z.string().min(1).nullable()
});
export type SetActiveCharacterBody = z.infer<typeof setActiveCharacterBodySchema>;

export const updateCampaignBodySchema = z
  .object({
    name: z.string().min(1).optional(),
    characterCardId: z.string().min(1).nullable().optional(),
    personaId: z.string().min(1).nullable().optional(),
    activePresetId: z.string().min(1).nullable().optional(),
    active_preset_id: z.string().min(1).nullable().optional()
  })
  .strict();
export type UpdateCampaignBody = z.infer<typeof updateCampaignBodySchema>;

export const canonicalQuestKindSchema = z.enum([
  "combat",
  "delivery",
  "escort",
  "investigation",
  "dungeon",
  "festival",
  "rift_response",
  "travel",
  "interaction",
  "hybrid"
]);
export type CanonicalQuestKind = z.infer<typeof canonicalQuestKindSchema>;

export const questRunStatusSchema = z.enum([
  "active",
  "completed",
  "failed",
  "abandoned"
]);
export type QuestRunStatus = z.infer<typeof questRunStatusSchema>;

export const questStepStatusSchema = z.enum([
  "pending",
  "active",
  "completed",
  "failed",
  "skipped"
]);
export type QuestStepStatus = z.infer<typeof questStepStatusSchema>;

export const questObjectiveStepTypeSchema = z.enum([
  "kill",
  "delivery",
  "escort",
  "investigate",
  "dungeon_clear",
  "travel",
  "talk",
  "collect",
  "use_item",
  "survive",
  "rift_response"
]);
export type QuestObjectiveStepType = z.infer<typeof questObjectiveStepTypeSchema>;

export const followerAssignmentStatusSchema = z.enum([
  "offered",
  "assigned",
  "active",
  "completed",
  "dismissed",
  "expired"
]);
export type FollowerAssignmentStatus = z.infer<typeof followerAssignmentStatusSchema>;

export const locationUnlockStatusSchema = z.enum([
  "locked",
  "discovered",
  "unlocked",
  "blocked"
]);
export type LocationUnlockStatus = z.infer<typeof locationUnlockStatusSchema>;

export const worldEventStatusSchema = z.enum([
  "pending",
  "active",
  "resolved",
  "expired",
  "cancelled"
]);
export type WorldEventStatus = z.infer<typeof worldEventStatusSchema>;

export const worldEventTypeSchema = z.enum([
  "rift_opening",
  "festival_window",
  "dungeon_emergency",
  "access_override",
  "weather_anomaly",
  "story_incident"
]);
export type WorldEventType = z.infer<typeof worldEventTypeSchema>;

export const personaProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  personality: z.string().min(1),
  description: z.string().min(1),
  scenario: z.string().min(1),
  backstory: z.string().min(1),
  classId: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1)
});
export type PersonaProfile = z.infer<typeof personaProfileSchema>;

export const narrationSceneContextSchema = z.object({
  locationId: z.string(),
  activeEnemies: z.array(z.unknown()),
  companionsPresent: z.array(z.unknown()),
  craftingContext: z
    .object({
      recipeName: z.string(),
      recipeDescription: z.string(),
      station: z.string(),
      outputItemName: z.string(),
      companionNote: z.string()
    })
    .optional()
});

export const companionCardSchema = z.object({
  id: z.string(),
  name: z.string(),
  personality: z.string(),
  class: z.string()
});

export const activeCharacterCardSchema = z.object({
  id: z.string(),
  name: z.string(),
  personality: z.string(),
  description: z.string(),
  scenario: z.string(),
  backstory: z.string(),
  classId: z.string(),
  first_message: z.string(),
  example_messages: z.string()
});

export const narrationRequestSchema = z.object({
  resolvedResult: resolvedResultSchema,
  sceneContext: narrationSceneContextSchema,
  recentHistory: z.array(z.string()),
  companionCards: z.array(companionCardSchema),
  activeCharacterCard: activeCharacterCardSchema.optional(),
  personaProfile: z
    .object({
      id: z.string(),
      name: z.string(),
      personality: z.string(),
      description: z.string(),
      scenario: z.string(),
      backstory: z.string(),
      classId: z.string()
    })
    .optional(),
  replyMode: z.enum(["narrator-primary", "char-primary"]).optional(),
  playerUtterance: z.string().optional(),
  resolvedMode: turnResolvedModeSchema.optional(),
  inputMode: turnInputModeSchema.optional(),
  memoryContext: z
    .object({
      essentials: z.array(z.string()),
      triggeredLore: z.array(z.string()),
      rollingSummary: z.string().nullable(),
      canonSlices: z.array(
        z.object({
          id: z.string(),
          title: z.string(),
          content: z.string()
        })
      )
    })
    .optional()
});

export type NarrationRequest = z.infer<typeof narrationRequestSchema>;
