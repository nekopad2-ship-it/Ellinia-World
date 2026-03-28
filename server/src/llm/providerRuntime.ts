import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { apiProviders, appSettings } from "../db/schema.js";

export type RuntimeRole = "narrator" | "extractor";

const ROLE_SETTING_KEYS: Record<RuntimeRole, { providerId: string; model: string }> = {
  narrator: {
    providerId: "narrator_provider_id",
    model: "narrator_model"
  },
  extractor: {
    providerId: "extractor_provider_id",
    model: "extractor_model"
  }
};

const FALLBACK_PROVIDER = {
  id: "fallback-deepseek",
  baseUrl: "https://api.deepseek.com/chat/completions",
  model: "deepseek-chat",
  apiKeyEnvVar: "DEEPSEEK_API_KEY",
  providerType: "custom" as const
};

function trimSettingValue(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function buildChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim();
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed.replace(/\/+$/, "")}/chat/completions`;
}

export function buildModelsEndpointUrl(input: {
  baseUrl: string;
  modelsEndpoint: string;
}) {
  const endpoint = input.modelsEndpoint.trim();
  if (/^https?:\/\//i.test(endpoint)) {
    return endpoint;
  }
  try {
    return new URL(endpoint, input.baseUrl).toString();
  } catch {
    const prefix = input.baseUrl.replace(/\/+$/, "");
    const suffix = endpoint.replace(/^\/+/, "");
    return `${prefix}/${suffix}`;
  }
}

export async function getRuntimeLlmConfig(role: RuntimeRole): Promise<{
  providerId: string;
  providerType: "nanogpt" | "openai" | "openrouter" | "custom";
  chatCompletionsUrl: string;
  model: string;
  apiKeyEnvVar: string;
  apiKey: string;
}> {
  const keys = ROLE_SETTING_KEYS[role];
  const rows = await db
    .select({
      key: appSettings.key,
      value: appSettings.value
    })
    .from(appSettings)
    .where(inArray(appSettings.key, [keys.providerId, keys.model]));
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const configuredProviderId = trimSettingValue(byKey.get(keys.providerId));
  const configuredModel = trimSettingValue(byKey.get(keys.model));

  if (configuredProviderId) {
    const [provider] = await db
      .select({
        id: apiProviders.id,
        name: apiProviders.name,
        baseUrl: apiProviders.baseUrl,
        providerType: apiProviders.providerType,
        apiKeyEnvVar: apiProviders.apiKeyEnvVar
      })
      .from(apiProviders)
      .where(eq(apiProviders.id, configuredProviderId))
      .limit(1);

    if (provider) {
      const apiKey = process.env[provider.apiKeyEnvVar];
      if (!apiKey || apiKey.trim().length === 0) {
        throw new Error(
          `Provider "${provider.name ?? provider.id}" is configured but env var ${provider.apiKeyEnvVar} is missing.`
        );
      }
      if (!configuredModel) {
        throw new Error(`No ${role} model is configured in app_settings.`);
      }
      return {
        providerId: provider.id,
        providerType: provider.providerType,
        chatCompletionsUrl: buildChatCompletionsUrl(provider.baseUrl),
        model: configuredModel,
        apiKeyEnvVar: provider.apiKeyEnvVar,
        apiKey
      };
    }
  }

  const fallbackKey = process.env[FALLBACK_PROVIDER.apiKeyEnvVar];
  if (!fallbackKey || fallbackKey.trim().length === 0) {
    throw new Error(
      `${FALLBACK_PROVIDER.apiKeyEnvVar} is required until runtime provider settings are configured.`
    );
  }
  return {
    providerId: FALLBACK_PROVIDER.id,
    providerType: FALLBACK_PROVIDER.providerType,
    chatCompletionsUrl: FALLBACK_PROVIDER.baseUrl,
    model: configuredModel ?? FALLBACK_PROVIDER.model,
    apiKeyEnvVar: FALLBACK_PROVIDER.apiKeyEnvVar,
    apiKey: fallbackKey
  };
}

export async function setAppSetting(key: string, value: string) {
  await db
    .insert(appSettings)
    .values({
      key,
      value
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value,
        updatedAt: sql`CURRENT_TIMESTAMP`
      }
    });
}

export async function clearSettingsForProvider(providerId: string) {
  const rows = await db
    .select({
      key: appSettings.key
    })
    .from(appSettings)
    .where(
      and(
        inArray(appSettings.key, ["narrator_provider_id", "extractor_provider_id"]),
        eq(appSettings.value, providerId)
      )
    );

  const keysToDelete = new Set<string>();
  for (const row of rows) {
    keysToDelete.add(row.key);
    if (row.key === "narrator_provider_id") keysToDelete.add("narrator_model");
    if (row.key === "extractor_provider_id") keysToDelete.add("extractor_model");
  }

  for (const key of keysToDelete) {
    await db.delete(appSettings).where(eq(appSettings.key, key));
  }
}
