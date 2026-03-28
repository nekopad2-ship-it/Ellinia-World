import { desc, eq, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { db } from "../db/client.js";
import { campaigns, promptPresets } from "../db/schema.js";

const promptPresetCreateSchema = z.object({
  name: z.string().trim().min(1),
  systemPrompt: z.string().trim().min(1),
  instructionFormat: z.string().trim().optional().default(""),
  isDefault: z.boolean().optional().default(false)
});

const promptPresetPatchSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    systemPrompt: z.string().trim().min(1).optional(),
    instructionFormat: z.string().trim().optional(),
    isDefault: z.boolean().optional()
  })
  .strict();

const presetIdParamSchema = z.object({
  id: z.string().trim().min(1)
});

function flattenPromptContent(content: unknown): string {
  if (typeof content === "string") {
    return content.trim();
  }
  if (Array.isArray(content)) {
    return content
      .map((entry) => flattenPromptContent(entry))
      .filter((entry) => entry.length > 0)
      .join("\n");
  }
  if (!content || typeof content !== "object") {
    return "";
  }

  const row = content as Record<string, unknown>;
  const preferredKeys = ["text", "content", "value", "prompt"];
  for (const key of preferredKeys) {
    const value = flattenPromptContent(row[key]);
    if (value.length > 0) return value;
  }

  const fragments = Object.values(row)
    .map((value) => flattenPromptContent(value))
    .filter((value) => value.length > 0);
  return fragments.join("\n").trim();
}

function flattenStPrompts(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const row = payload as Record<string, unknown>;
  const promptsCandidate =
    row.prompts ??
    ((row.preset as Record<string, unknown> | undefined)?.prompts ?? null) ??
    ((row.data as Record<string, unknown> | undefined)?.prompts ?? null);

  if (!Array.isArray(promptsCandidate)) return null;

  const blocks = promptsCandidate
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const promptRow = entry as Record<string, unknown>;
      const roleValue = String(promptRow.role ?? "system").trim() || "system";
      const contentValue = flattenPromptContent(promptRow.content);
      if (!contentValue) return null;
      return `[${roleValue.toUpperCase()}]\n${contentValue}`;
    })
    .filter((entry): entry is string => Boolean(entry));

  if (blocks.length === 0) return null;
  return blocks.join("\n\n");
}

function importedPresetName(payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    return "Imported ST Preset";
  }

  const row = payload as Record<string, unknown>;
  const directName = typeof row.name === "string" ? row.name.trim() : "";
  if (directName) return directName;

  const presetName =
    row.preset && typeof row.preset === "object"
      ? typeof (row.preset as Record<string, unknown>).name === "string"
        ? String((row.preset as Record<string, unknown>).name).trim()
        : ""
      : "";
  if (presetName) return presetName;

  return "Imported ST Preset";
}

async function listPromptPresets() {
  const rows = await db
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
    .orderBy(desc(promptPresets.isDefault), desc(promptPresets.updatedAt), desc(promptPresets.createdAt));
  return rows;
}

export const presetsRoute: FastifyPluginAsync = async (app) => {
  app.get("/api/presets", async (_, reply) => {
    try {
      return reply.status(200).send(await listPromptPresets());
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load prompt presets." });
    }
  });

  app.post("/api/presets", async (request, reply) => {
    const bodyResult = promptPresetCreateSchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    try {
      const body = bodyResult.data;
      const presetId = crypto.randomUUID();
      await db.transaction(async (tx) => {
        if (body.isDefault) {
          await tx.update(promptPresets).set({
            isDefault: false,
            updatedAt: sql`CURRENT_TIMESTAMP`
          });
        }

        await tx.insert(promptPresets).values({
          id: presetId,
          name: body.name,
          systemPrompt: body.systemPrompt,
          instructionFormat: body.instructionFormat,
          isDefault: body.isDefault
        });
      });

      const [created] = await db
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
        .where(eq(promptPresets.id, presetId))
        .limit(1);

      return reply.status(201).send(created);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to create prompt preset." });
    }
  });

  app.patch("/api/presets/:id", async (request, reply) => {
    const paramsResult = presetIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = promptPresetPatchSchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    const body = bodyResult.data;
    if (
      body.name === undefined &&
      body.systemPrompt === undefined &&
      body.instructionFormat === undefined &&
      body.isDefault === undefined
    ) {
      return reply.status(400).send({ error: "No fields provided." });
    }

    try {
      const { id } = paramsResult.data;
      const [existing] = await db
        .select({ id: promptPresets.id })
        .from(promptPresets)
        .where(eq(promptPresets.id, id))
        .limit(1);
      if (!existing) {
        return reply.status(404).send({ error: "Prompt preset not found." });
      }

      await db.transaction(async (tx) => {
        if (body.isDefault === true) {
          await tx.update(promptPresets).set({
            isDefault: false,
            updatedAt: sql`CURRENT_TIMESTAMP`
          });
        }

        await tx
          .update(promptPresets)
          .set({
            name: body.name,
            systemPrompt: body.systemPrompt,
            instructionFormat: body.instructionFormat,
            isDefault: body.isDefault,
            updatedAt: sql`CURRENT_TIMESTAMP`
          })
          .where(eq(promptPresets.id, id));
      });

      const [updated] = await db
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
        .where(eq(promptPresets.id, id))
        .limit(1);

      return reply.status(200).send(updated);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to update prompt preset." });
    }
  });

  app.post("/api/presets/:id/default", async (request, reply) => {
    const paramsResult = presetIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    try {
      const { id } = paramsResult.data;
      const [existing] = await db
        .select({ id: promptPresets.id })
        .from(promptPresets)
        .where(eq(promptPresets.id, id))
        .limit(1);
      if (!existing) {
        return reply.status(404).send({ error: "Prompt preset not found." });
      }

      await db.transaction(async (tx) => {
        await tx.update(promptPresets).set({
          isDefault: false,
          updatedAt: sql`CURRENT_TIMESTAMP`
        });
        await tx
          .update(promptPresets)
          .set({
            isDefault: true,
            updatedAt: sql`CURRENT_TIMESTAMP`
          })
          .where(eq(promptPresets.id, id));
      });

      const [updated] = await db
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
        .where(eq(promptPresets.id, id))
        .limit(1);

      return reply.status(200).send(updated);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to set default prompt preset." });
    }
  });

  app.delete("/api/presets/:id", async (request, reply) => {
    const paramsResult = presetIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    try {
      const { id } = paramsResult.data;
      const [existing] = await db
        .select({ id: promptPresets.id })
        .from(promptPresets)
        .where(eq(promptPresets.id, id))
        .limit(1);
      if (!existing) {
        return reply.status(404).send({ error: "Prompt preset not found." });
      }

      await db.transaction(async (tx) => {
        await tx
          .update(campaigns)
          .set({
            activePresetId: null,
            updatedAt: sql`CURRENT_TIMESTAMP`
          })
          .where(eq(campaigns.activePresetId, id));
        await tx.delete(promptPresets).where(eq(promptPresets.id, id));
      });

      return reply.status(200).send({ success: true });
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to delete prompt preset." });
    }
  });

  app.post("/api/presets/import-st", async (request, reply) => {
    try {
      const payload = request.body as unknown;
      const flattenedSystemPrompt = flattenStPrompts(payload);
      if (!flattenedSystemPrompt) {
        return reply.status(400).send({
          error: "Invalid SillyTavern preset format. Expected prompts array with role/content."
        });
      }

      const presetId = crypto.randomUUID();
      await db.insert(promptPresets).values({
        id: presetId,
        name: importedPresetName(payload),
        systemPrompt: flattenedSystemPrompt,
        instructionFormat: "sillytavern-import",
        isDefault: false
      });

      const [created] = await db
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
        .where(eq(promptPresets.id, presetId))
        .limit(1);

      return reply.status(201).send(created);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to import SillyTavern preset." });
    }
  });
};
