import { desc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { db } from "../db/client.js";
import { apiProviders, appSettings } from "../db/schema.js";
import { buildModelsEndpointUrl, clearSettingsForProvider, setAppSetting } from "../llm/providerRuntime.js";

const providerTypeSchema = z.enum(["nanogpt", "openai", "openrouter", "custom"]);

const providerBodySchema = z.object({
  name: z.string().trim().min(1),
  baseUrl: z.string().trim().min(1),
  providerType: providerTypeSchema,
  apiKeyEnvVar: z
    .string()
    .trim()
    .min(1)
    .regex(/^[A-Z_][A-Z0-9_]*$/),
  modelsEndpoint: z.string().trim().optional().default("")
});

const settingsPatchSchema = z
  .object({
    narrator_provider_id: z.string().trim().min(1).nullable().optional(),
    narrator_model: z.string().trim().min(1).nullable().optional(),
    extractor_provider_id: z.string().trim().min(1).nullable().optional(),
    extractor_model: z.string().trim().min(1).nullable().optional()
  })
  .strict();

const providerIdParamSchema = z.object({
  id: z.string().min(1)
});

const CACHE_PREFIX = "provider_models_cache:";
const CACHE_TTL_MS = 60 * 60 * 1000;
const SETTINGS_KEYS = [
  "narrator_provider_id",
  "narrator_model",
  "extractor_provider_id",
  "extractor_model"
] as const;

type ModelsCachePayload = {
  fetchedAt: number;
  expiresAt: number;
  models: string[];
};

function parseModelIds(payload: unknown): string[] {
  if (Array.isArray(payload)) {
    return payload
      .map((entry) => {
        if (typeof entry === "string") return entry;
        if (entry && typeof entry === "object") {
          const row = entry as Record<string, unknown>;
          if (typeof row.id === "string") return row.id;
          if (typeof row.name === "string") return row.name;
          if (typeof row.model === "string") return row.model;
        }
        return null;
      })
      .filter((entry): entry is string => Boolean(entry));
  }

  if (payload && typeof payload === "object") {
    const row = payload as Record<string, unknown>;
    if (Array.isArray(row.data)) return parseModelIds(row.data);
    if (Array.isArray(row.models)) return parseModelIds(row.models);
    if (Array.isArray(row.result)) return parseModelIds(row.result);
    if (row.result && typeof row.result === "object") {
      const nested = row.result as Record<string, unknown>;
      if (Array.isArray(nested.data)) return parseModelIds(nested.data);
      if (Array.isArray(nested.models)) return parseModelIds(nested.models);
    }
  }

  return [];
}

function uniqueSorted(values: string[]): string[] {
  const normalized = values
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  return Array.from(new Set(normalized)).sort((a, b) => a.localeCompare(b));
}

function defaultModelsEndpoint(providerType: z.infer<typeof providerTypeSchema>) {
  if (providerType === "nanogpt") return "/api/v1/models";
  if (providerType === "openrouter") return "/api/v1/models";
  return "/v1/models";
}

function resolveProviderModelsEndpoint(input: {
  providerType: z.infer<typeof providerTypeSchema>;
  modelsEndpoint: string;
}) {
  const trimmed = input.modelsEndpoint.trim();
  return trimmed.length > 0 ? trimmed : defaultModelsEndpoint(input.providerType);
}

function parseModelsCache(value: string | null | undefined): ModelsCachePayload | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as ModelsCachePayload;
    if (!Array.isArray(parsed.models)) return null;
    if (typeof parsed.expiresAt !== "number") return null;
    return {
      fetchedAt: Number(parsed.fetchedAt ?? 0),
      expiresAt: parsed.expiresAt,
      models: uniqueSorted(parsed.models.map((entry) => String(entry)))
    };
  } catch {
    return null;
  }
}

async function readSettings() {
  const rows = await db
    .select({
      key: appSettings.key,
      value: appSettings.value
    })
    .from(appSettings)
    .where(inArray(appSettings.key, [...SETTINGS_KEYS]));
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  return {
    narrator_provider_id: byKey.get("narrator_provider_id") ?? null,
    narrator_model: byKey.get("narrator_model") ?? null,
    extractor_provider_id: byKey.get("extractor_provider_id") ?? null,
    extractor_model: byKey.get("extractor_model") ?? null
  };
}

export const settingsRoute: FastifyPluginAsync = async (app) => {
  app.get("/api/settings/providers", async (_, reply) => {
    try {
      const providers = await db
        .select({
          id: apiProviders.id,
          name: apiProviders.name,
          base_url: apiProviders.baseUrl,
          provider_type: apiProviders.providerType,
          api_key_env_var: apiProviders.apiKeyEnvVar,
          models_endpoint: apiProviders.modelsEndpoint,
          created_at: apiProviders.createdAt,
          updated_at: apiProviders.updatedAt
        })
        .from(apiProviders)
        .orderBy(desc(apiProviders.updatedAt), desc(apiProviders.createdAt));
      return reply.status(200).send(providers);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load providers." });
    }
  });

  app.post("/api/settings/providers", async (request, reply) => {
    const bodyResult = providerBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    try {
      const body = bodyResult.data;
      const id = crypto.randomUUID();
      await db.insert(apiProviders).values({
        id,
        name: body.name,
        baseUrl: body.baseUrl,
        providerType: body.providerType,
        apiKeyEnvVar: body.apiKeyEnvVar,
        modelsEndpoint: resolveProviderModelsEndpoint({
          providerType: body.providerType,
          modelsEndpoint: body.modelsEndpoint
        })
      });

      const [created] = await db
        .select({
          id: apiProviders.id,
          name: apiProviders.name,
          base_url: apiProviders.baseUrl,
          provider_type: apiProviders.providerType,
          api_key_env_var: apiProviders.apiKeyEnvVar,
          models_endpoint: apiProviders.modelsEndpoint,
          created_at: apiProviders.createdAt,
          updated_at: apiProviders.updatedAt
        })
        .from(apiProviders)
        .where(eq(apiProviders.id, id))
        .limit(1);

      return reply.status(201).send(created);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to create provider." });
    }
  });

  app.patch("/api/settings/providers/:id", async (request, reply) => {
    const paramsResult = providerIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = providerBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    try {
      const { id } = paramsResult.data;
      const body = bodyResult.data;
      const [existing] = await db
        .select({ id: apiProviders.id })
        .from(apiProviders)
        .where(eq(apiProviders.id, id))
        .limit(1);
      if (!existing) {
        return reply.status(404).send({ error: "Provider not found." });
      }

      await db
        .update(apiProviders)
        .set({
          name: body.name,
          baseUrl: body.baseUrl,
          providerType: body.providerType,
          apiKeyEnvVar: body.apiKeyEnvVar,
          modelsEndpoint: resolveProviderModelsEndpoint({
            providerType: body.providerType,
            modelsEndpoint: body.modelsEndpoint
          }),
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(apiProviders.id, id));

      const [updated] = await db
        .select({
          id: apiProviders.id,
          name: apiProviders.name,
          base_url: apiProviders.baseUrl,
          provider_type: apiProviders.providerType,
          api_key_env_var: apiProviders.apiKeyEnvVar,
          models_endpoint: apiProviders.modelsEndpoint,
          created_at: apiProviders.createdAt,
          updated_at: apiProviders.updatedAt
        })
        .from(apiProviders)
        .where(eq(apiProviders.id, id))
        .limit(1);

      return reply.status(200).send(updated);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to update provider." });
    }
  });

  app.delete("/api/settings/providers/:id", async (request, reply) => {
    const paramsResult = providerIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    try {
      const { id } = paramsResult.data;
      const [existing] = await db
        .select({ id: apiProviders.id })
        .from(apiProviders)
        .where(eq(apiProviders.id, id))
        .limit(1);
      if (!existing) {
        return reply.status(404).send({ error: "Provider not found." });
      }

      await clearSettingsForProvider(id);
      await db.delete(apiProviders).where(eq(apiProviders.id, id));
      await db.delete(appSettings).where(eq(appSettings.key, `${CACHE_PREFIX}${id}`));

      return reply.status(200).send({ success: true });
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to delete provider." });
    }
  });

  app.get("/api/settings/providers/:id/models", async (request, reply) => {
    const paramsResult = providerIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const { id } = paramsResult.data;
    const cacheKey = `${CACHE_PREFIX}${id}`;

    try {
      const [cacheRow] = await db
        .select({
          value: appSettings.value
        })
        .from(appSettings)
        .where(eq(appSettings.key, cacheKey))
        .limit(1);
      const cache = parseModelsCache(cacheRow?.value);
      if (cache && cache.expiresAt > Date.now()) {
        return reply.status(200).send({ provider_id: id, cached: true, models: cache.models });
      }

      const [provider] = await db
        .select({
          id: apiProviders.id,
          base_url: apiProviders.baseUrl,
          api_key_env_var: apiProviders.apiKeyEnvVar,
          models_endpoint: apiProviders.modelsEndpoint
        })
        .from(apiProviders)
        .where(eq(apiProviders.id, id))
        .limit(1);
      if (!provider) {
        return reply.status(404).send({ error: "Provider not found." });
      }

      const apiKey = process.env[provider.api_key_env_var];
      if (!apiKey || apiKey.trim().length === 0) {
        return reply.status(400).send({
          error: `Missing environment variable: ${provider.api_key_env_var}`
        });
      }

      const endpoint = buildModelsEndpointUrl({
        baseUrl: provider.base_url,
        modelsEndpoint: provider.models_endpoint
      });
      const response = await fetch(endpoint, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "x-api-key": apiKey,
          Accept: "application/json"
        }
      });

      if (!response.ok) {
        const body = await response.text();
        return reply.status(502).send({
          error: `Provider models endpoint failed (${response.status} ${response.statusText}): ${body}`
        });
      }

      const payload = (await response.json().catch(() => null)) as unknown;
      const models = uniqueSorted(parseModelIds(payload));
      if (models.length === 0) {
        return reply.status(502).send({
          error: "Provider returned no recognizable model ids."
        });
      }

      await setAppSetting(
        cacheKey,
        JSON.stringify({
          fetchedAt: Date.now(),
          expiresAt: Date.now() + CACHE_TTL_MS,
          models
        } satisfies ModelsCachePayload)
      );

      return reply.status(200).send({
        provider_id: id,
        cached: false,
        models
      });
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load provider models." });
    }
  });

  app.get("/api/settings", async (_, reply) => {
    try {
      return reply.status(200).send(await readSettings());
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load app settings." });
    }
  });

  app.patch("/api/settings", async (request, reply) => {
    const bodyResult = settingsPatchSchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    try {
      const patch = bodyResult.data;
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) continue;
        if (value === null) {
          await db.delete(appSettings).where(eq(appSettings.key, key));
          continue;
        }
        await setAppSetting(key, value);
      }

      return reply.status(200).send(await readSettings());
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to update app settings." });
    }
  });
};
