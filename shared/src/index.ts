import { z } from "zod";

export const healthResponseSchema = z.object({
  status: z.literal("ok")
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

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
  rawText: z.string().nullable().optional()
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
  playerName: z.string().min(1),
  className: z.string().min(1),
  personality: z.string().min(1),
  description: z.string().min(1),
  scenario: z.string().min(1),
  backstory: z.string().min(1)
});

export type CreateCampaignBody = z.infer<typeof createCampaignBodySchema>;

export const campaignIdParamSchema = z.object({
  id: z.string().min(1)
});

export type CampaignIdParam = z.infer<typeof campaignIdParamSchema>;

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

export const narrationPlayerCardSchema = z.object({
  name: z.string(),
  class: z.string(),
  personality: z.string()
});

export const companionCardSchema = z.object({
  id: z.string(),
  name: z.string(),
  personality: z.string(),
  class: z.string()
});

export const narrationRequestSchema = z.object({
  resolvedResult: resolvedResultSchema,
  sceneContext: narrationSceneContextSchema,
  recentHistory: z.array(z.string()),
  playerCard: narrationPlayerCardSchema,
  companionCards: z.array(companionCardSchema)
});

export type NarrationRequest = z.infer<typeof narrationRequestSchema>;
