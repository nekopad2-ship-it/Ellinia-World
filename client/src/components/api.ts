import type { PlayerIntent, ResolvedResult, TurnInputMode, TurnRouteResult } from "@ellinia/shared";
import { API_BASE_URL } from "../config";

export type CampaignListItem = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  starred?: boolean;
  locationName?: string | null;
  level?: number | null;
  characterCardId?: string | null;
  personaId?: string | null;
  activePresetId?: string | null;
  characterName?: string | null;
  characterLibraryLabel?: string | null;
  personaName?: string | null;
  presetName?: string | null;
};

export type ClassTemplate = {
  id: string;
  name: string;
  baseAc: number;
};

export type ItemTemplate = {
  id: string;
  name: string;
  description: string;
  itemType: "weapon" | "armor" | "consumable" | "material" | "quest";
  damageBase: number | null;
  damageStat: "str" | "dex" | "int" | "wis" | "none" | null;
  acBonus: number | null;
  effectJson: string | null;
  value: number;
};

export type SkillTemplate = {
  id: string;
  name: string;
  description: string;
  classId: string;
  cooldownRounds: number;
  damageBase: number;
  damageStat: "str" | "dex" | "int" | "wis" | "none";
  effectType: "damage" | "buff" | "debuff" | "utility" | "none";
  effectDurationRounds: number;
};

export type RecipeTemplate = {
  id: string;
  name: string;
  station: "forge" | "alchemy-table";
  requiredClassId: string;
  ingredientsJson: Array<{
    itemTemplateId: string;
    quantity: number;
  }>;
  outputItemTemplateId: string;
  outputItemName?: string;
  outputQuantity: number;
  description: string;
};

export type CampaignState = {
  campaign: {
    id: string;
    name: string;
    characterCardId?: string | null;
    personaId?: string | null;
    activePresetId?: string | null;
    createdAt: string;
    updatedAt: string;
  };
  characterCardId?: string | null;
  personaId?: string | null;
  activePresetId?: string | null;
  phase?: "exploration" | "combat" | "town" | "dialogue" | "rest";
  available_actions?: Array<{
    id:
      | "attack"
      | "guard"
      | "run"
      | "hide"
      | "use-item"
      | "use-skill"
      | "talk"
      | "travel"
      | "craft"
      | "rest"
      | "inspect";
    label: string;
  }>;
  talk_action_label?: string;
  playerState: {
    id: string;
    campaignId: string;
    name: string;
    classId: string;
    personality: string;
    description: string;
    scenario: string;
    backstory: string;
    portraitPath?: string | null;
    hpCurrent: number;
    hpMax: number;
    level: number;
    xpCurrent: number;
    xpToNextLevel: number;
    currentLocationId: string;
    mesos: number;
  } | null;
  inventoryItems: Array<{
    id: string;
    itemTemplateId: string;
    quantity: number;
    isEquipped?: boolean;
  }>;
  unlockedSkills: Array<{
    id: string;
    skillTemplateId: string;
    cooldownRemaining: number;
  }>;
  questProgress?: Array<{
    id: string;
    questRunId?: string;
    runIndex?: number;
    questTemplateId: string;
    status: "active" | "completed" | "failed";
    progressJson: string;
  }>;
  questRuns?: CampaignQuest[];
  companionStates?: Array<{
    id: string;
    npcTemplateId: string;
    isActive: boolean;
    hpCurrent: number;
    hpMax: number;
    portraitPath?: string | null;
    relationshipValue: number;
    npcName: string;
    npcPersonality: string;
    classId: string;
  }>;
  companionState?: Array<{
    id: string;
    npcTemplateId: string;
    isActive: boolean;
    hpCurrent: number;
    hpMax: number;
    portraitPath?: string | null;
    relationshipValue: number;
    npcName: string;
    npcPersonality: string;
    classId: string;
  }>;
  companionTemplates: Array<{
    id: string;
    companionTemplateId?: string;
    name: string;
    description: string;
    personality: string;
    classId: string;
    hp: number;
    ac: number;
  }>;
  followerAssignments?: Array<{
    id: string;
    campaignId: string;
    followerTemplateId: string;
    npcTemplateId: string | null;
    assignmentStatus: "offered" | "assigned" | "active" | "completed" | "dismissed" | "expired";
    assignedAt: string | null;
    releasedAt: string | null;
    expiresAt: string | null;
    name: string;
    followerType: "temporary_contract" | "story_milestone" | "guest_party" | "escort";
  }>;
  availableTravelDestinations?: Array<{
    id: string;
    name: string;
    locationType: string;
    isCurrent: boolean;
    unlockStatus?: "current" | "default" | "discovered" | "unlocked" | "locked";
    isAccessible?: boolean;
    facilities: Array<{
      id: string;
      name: string;
      facilityType: string;
    }>;
  }>;
  sceneState: {
    id: string;
    campaignId: string;
    locationId: string;
    locationName?: string;
    locationIsSafe?: boolean;
    locationRestEligible?: boolean;
    locationCraftingStations?: string[];
    activeEnemiesJson: string;
    sceneDescription: string;
    inCombat: boolean;
    phase?: "exploration" | "combat" | "town" | "dialogue" | "rest";
    availableActionsJson?: string;
    talkActionLabel?: string;
  } | null;
  characterCard?: {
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
    sourceType: "seeded" | "user-created";
    createdAt: string;
    updatedAt: string;
  } | null;
  persona?: {
    id: string;
    name: string;
    personality: string;
    description: string;
    scenario: string;
    backstory: string;
    classId: string;
    createdAt: string;
    updatedAt: string;
  } | null;
  activePreset?: {
    id: string;
    name: string;
    system_prompt: string;
    instruction_format: string;
    is_default: boolean;
    created_at: string;
    updated_at: string;
  } | null;
  turnHistory: Array<{
    id: string;
    turnNumber: number;
    playerInput: string;
    narration: string;
    resolvedResultJson?: string;
  }>;
  chatMessages?: Array<{
    id: string;
    campaignId: string;
    turnNumber: number | null;
    role: "user" | "char" | "narrator" | "great-sage" | "system";
    speakerId: string | null;
    content: string;
    metadataJson: string | null;
    createdAt: string;
  }>;
};

export type CreateCampaignBody = {
  name: string;
  characterCardId: string;
  personaId?: string | null;
  activePresetId?: string | null;
};

export type TurnResponse =
  | {
      resolvedResult: ResolvedResult;
      narration: string;
      replyRole?: "narrator" | "char";
      replySpeakerId?: string | null;
      routeResult?: TurnRouteResult;
      inputMode?: TurnInputMode;
      success?: boolean;
      rejectionReason?: string | null;
    }
  | {
      success: false;
      rejectionReason: "death";
      narration: string;
      replyRole?: "narrator" | "char";
      replySpeakerId?: string | null;
      routeResult?: TurnRouteResult;
      inputMode?: TurnInputMode;
    };

export type TurnStreamReadyPayload = {
  replyRole?: "narrator" | "char";
  replySpeakerId?: string | null;
};

export type TurnStreamOptions = {
  signal?: AbortSignal;
  onReady?: (payload: TurnStreamReadyPayload) => void;
  onToken?: (token: string) => void;
};

export type TurnPartialStreamResult = {
  partial: true;
  warning: string;
  narration: string;
  replyRole?: "narrator" | "char";
  replySpeakerId?: string | null;
};

export type TurnStreamResult = TurnResponse | TurnPartialStreamResult;

type EncounterResponse = {
  id: string;
  campaignId: string;
  locationId: string;
  activeEnemiesJson: string;
  sceneDescription: string;
  inCombat: boolean;
  updatedAt: string;
};

export type QuestTemplate = {
  id: string;
  name: string;
  description: string;
  questType:
    | "kill"
    | "delivery"
    | "escort"
    | "investigation"
    | "dungeon_clear"
    | "festival_escort"
    | "rift_response"
    | "travel"
    | "interaction"
    | "hybrid";
  questKind?:
    | "combat"
    | "delivery"
    | "escort"
    | "investigation"
    | "dungeon"
    | "festival"
    | "rift_response"
    | "travel"
    | "interaction"
    | "hybrid";
  isRepeatable?: boolean;
  objectiveJson: string;
  xpReward: number;
  rewardMesos?: number;
};

export type CampaignQuest = {
  id: string;
  questRunId: string;
  runIndex: number;
  campaignId: string;
  questTemplateId: string;
  status: "active" | "completed" | "failed";
  progressJson: string;
  createdAt: string;
  updatedAt: string;
  rewardState?: "none" | "pending" | "available" | "claimed";
  template: QuestTemplate;
};

export type CharacterCardRecord = {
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
  sourceType: "seeded" | "user-created";
  createdAt: string;
  updatedAt: string;
};

export type ApiProviderRecord = {
  id: string;
  name: string;
  base_url: string;
  provider_type: "nanogpt" | "openai" | "openrouter" | "custom";
  api_key_env_var: string;
  models_endpoint: string;
  created_at: string;
  updated_at: string;
};

export type RuntimeSettingsRecord = {
  narrator_provider_id: string | null;
  narrator_model: string | null;
  extractor_provider_id: string | null;
  extractor_model: string | null;
};

export type PromptPresetRecord = {
  id: string;
  name: string;
  system_prompt: string;
  instruction_format: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
};

export type PersonaProfileRecord = {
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

function deriveApiErrorMessage(payload: unknown, status: number): string {
  if (typeof payload === "string" && payload.trim().length > 0) return payload;
  if (payload && typeof payload === "object") {
    const candidate = payload as {
      error?: unknown;
      message?: unknown;
      fieldErrors?: Record<string, string[]>;
      formErrors?: string[];
    };

    if (typeof candidate.error === "string" && candidate.error.trim().length > 0) {
      return candidate.error;
    }
    if (typeof candidate.message === "string" && candidate.message.trim().length > 0) {
      return candidate.message;
    }

    const nestedError =
      candidate.error && typeof candidate.error === "object"
        ? (candidate.error as {
            fieldErrors?: Record<string, string[]>;
            formErrors?: string[];
          })
        : null;
    const fieldErrors = nestedError?.fieldErrors ?? candidate.fieldErrors;
    const formErrors = nestedError?.formErrors ?? candidate.formErrors;

    if (Array.isArray(formErrors) && formErrors.length > 0) {
      return formErrors[0] ?? `Request failed with status ${status}`;
    }
    if (fieldErrors && typeof fieldErrors === "object") {
      for (const [field, errors] of Object.entries(fieldErrors)) {
        if (Array.isArray(errors) && errors.length > 0) {
          return `${field}: ${errors[0]}`;
        }
      }
    }

    try {
      return JSON.stringify(candidate.error ?? payload);
    } catch {
      return `Request failed with status ${status}`;
    }
  }
  return `Request failed with status ${status}`;
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init);
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMessage = deriveApiErrorMessage(payload, response.status);
    throw new Error(errorMessage);
  }

  return payload as T;
}

function parseSseBlock(block: string): { event: string; data: string } | null {
  if (!block.trim()) return null;

  let event = "message";
  const dataLines: string[] = [];

  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      event = line.slice(6).trim() || "message";
      continue;
    }
    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trim());
    }
  }

  if (dataLines.length === 0) return null;
  return {
    event,
    data: dataLines.join("\n")
  };
}

function parseJsonOrNull<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

function findSseBoundary(buffer: string): { index: number; length: number } | null {
  const lfBoundary = buffer.indexOf("\n\n");
  const crlfBoundary = buffer.indexOf("\r\n\r\n");

  if (lfBoundary === -1 && crlfBoundary === -1) return null;
  if (lfBoundary === -1) return { index: crlfBoundary, length: 4 };
  if (crlfBoundary === -1) return { index: lfBoundary, length: 2 };

  return lfBoundary < crlfBoundary
    ? { index: lfBoundary, length: 2 }
    : { index: crlfBoundary, length: 4 };
}

async function consumeTurnSse(
  response: Response,
  options?: TurnStreamOptions
): Promise<TurnStreamResult> {
  if (!response.body) {
    throw new Error("Turn stream body is missing.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let donePayload: TurnResponse | null = null;
  let streamedNarration = "";
  let streamedReplyRole: TurnStreamReadyPayload["replyRole"] | undefined;
  let streamedReplySpeakerId: TurnStreamReadyPayload["replySpeakerId"] | null = null;
  const handleStreamEvent = (event: { event: string; data: string }) => {
    if (event.event === "ready") {
      const payload = parseJsonOrNull<TurnStreamReadyPayload>(event.data);
      if (payload) {
        streamedReplyRole = payload.replyRole;
        streamedReplySpeakerId = payload.replySpeakerId ?? null;
        options?.onReady?.(payload);
      }
      return;
    }

    if (event.event === "token") {
      const payload = parseJsonOrNull<{ token?: string }>(event.data);
      if (payload?.token) {
        streamedNarration += payload.token;
        options?.onToken?.(payload.token);
      }
      return;
    }

    if (event.event === "done") {
      const payload = parseJsonOrNull<TurnResponse>(event.data);
      if (!payload) {
        throw new Error("Turn stream returned an invalid done payload.");
      }
      donePayload = payload;
      return;
    }

    if (event.event === "error") {
      const payload = parseJsonOrNull<{ error?: string }>(event.data);
      throw new Error(payload?.error ?? "Turn stream failed.");
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      while (true) {
        const boundary = findSseBoundary(buffer);
        if (!boundary) break;

        const block = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary.length);

        const event = parseSseBlock(block);
        if (!event) continue;
        handleStreamEvent(event);
      }
    }

    const trailingEvent = parseSseBlock(buffer.trim());
    if (trailingEvent) {
      handleStreamEvent(trailingEvent);
    }
  } finally {
    reader.releaseLock();
  }

  if (!donePayload) {
    if (streamedNarration.trim().length > 0) {
      return {
        partial: true,
        warning: "Stream ended early; partial reply kept.",
        narration: streamedNarration,
        replyRole: streamedReplyRole,
        replySpeakerId: streamedReplySpeakerId
      };
    }
    throw new Error("Turn stream ended before a final payload was received.");
  }

  return donePayload;
}

export function getCampaigns() {
  return fetchJson<CampaignListItem[]>("/campaigns");
}

export function getClasses() {
  return fetchJson<ClassTemplate[]>("/classes");
}

export function getItemTemplates() {
  return fetchJson<ItemTemplate[]>("/items");
}

export function getSkillTemplates() {
  return fetchJson<SkillTemplate[]>("/skills");
}

export async function getCraftingRecipes(campaignId: string): Promise<RecipeTemplate[]> {
  const rows = await fetchJson<
    Array<{
      id: string;
      name: string;
      station: "forge" | "alchemy-table";
      requiredClassId: string;
      ingredientsJson: string;
      outputItemTemplateId: string;
      outputItemName?: string;
      outputQuantity: number;
      description: string;
    }>
  >(`/campaigns/${campaignId}/recipes`);

  return rows.map((row) => ({
    ...row,
    ingredientsJson: (() => {
      try {
        const parsed = JSON.parse(row.ingredientsJson) as Array<{
          itemTemplateId?: string;
          quantity?: number;
        }>;
        return Array.isArray(parsed)
          ? parsed.map((entry) => ({
              itemTemplateId: String(entry.itemTemplateId ?? ""),
              quantity: Number(entry.quantity ?? 0)
            }))
          : [];
      } catch {
        return [];
      }
    })()
  }));
}

export function getCampaignState(campaignId: string) {
  return fetchJson<CampaignState>(`/campaigns/${campaignId}`);
}

export function getApiProviders() {
  return fetchJson<ApiProviderRecord[]>("/api/settings/providers");
}

export function createApiProvider(body: {
  name: string;
  baseUrl: string;
  providerType: "nanogpt" | "openai" | "openrouter" | "custom";
  apiKeyEnvVar: string;
  modelsEndpoint?: string;
}) {
  return fetchJson<ApiProviderRecord>("/api/settings/providers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function updateApiProvider(
  providerId: string,
  body: {
    name: string;
    baseUrl: string;
    providerType: "nanogpt" | "openai" | "openrouter" | "custom";
    apiKeyEnvVar: string;
    modelsEndpoint?: string;
  }
) {
  return fetchJson<ApiProviderRecord>(`/api/settings/providers/${providerId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function deleteApiProvider(providerId: string) {
  return fetchJson<{ success: boolean }>(`/api/settings/providers/${providerId}`, {
    method: "DELETE"
  });
}

export function getProviderModels(providerId: string) {
  return fetchJson<{
    provider_id: string;
    cached: boolean;
    models: string[];
  }>(`/api/settings/providers/${providerId}/models`);
}

export function getRuntimeSettings() {
  return fetchJson<RuntimeSettingsRecord>("/api/settings");
}

export function patchRuntimeSettings(
  body: Partial<{
    narrator_provider_id: string | null;
    narrator_model: string | null;
    extractor_provider_id: string | null;
    extractor_model: string | null;
  }>
) {
  return fetchJson<RuntimeSettingsRecord>("/api/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function getPromptPresets() {
  return fetchJson<PromptPresetRecord[]>("/api/presets");
}

export function getPersonaProfiles() {
  return fetchJson<PersonaProfileRecord[]>("/api/personas");
}

export function createPersonaProfile(body: {
  name: string;
  personality: string;
  description: string;
  scenario: string;
  backstory: string;
  classId: string;
}) {
  return fetchJson<PersonaProfileRecord>("/api/personas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function updatePersonaProfile(
  personaId: string,
  body: Partial<{
    name: string;
    personality: string;
    description: string;
    scenario: string;
    backstory: string;
    classId: string;
  }>
) {
  return fetchJson<PersonaProfileRecord>(`/api/personas/${personaId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function deletePersonaProfile(personaId: string) {
  return fetchJson<{ success: boolean }>(`/api/personas/${personaId}`, {
    method: "DELETE"
  });
}

export function createPromptPreset(body: {
  name: string;
  systemPrompt: string;
  instructionFormat?: string;
  isDefault?: boolean;
}) {
  return fetchJson<PromptPresetRecord>("/api/presets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function updatePromptPreset(
  presetId: string,
  body: Partial<{
    name: string;
    systemPrompt: string;
    instructionFormat: string;
    isDefault: boolean;
  }>
) {
  return fetchJson<PromptPresetRecord>(`/api/presets/${presetId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function setDefaultPromptPreset(presetId: string) {
  return fetchJson<PromptPresetRecord>(`/api/presets/${presetId}/default`, {
    method: "POST"
  });
}

export function deletePromptPreset(presetId: string) {
  return fetchJson<{ success: boolean }>(`/api/presets/${presetId}`, {
    method: "DELETE"
  });
}

export function importStPromptPreset(payload: unknown) {
  return fetchJson<PromptPresetRecord>("/api/presets/import-st", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

export function getCharacterCards() {
  return fetchJson<CharacterCardRecord[]>("/character-cards");
}

export function createCharacterCard(body: {
  name: string;
  libraryLabel?: string | null;
  personality: string;
  description: string;
  scenario: string;
  backstory: string;
  classId: string;
  first_message?: string;
  example_messages?: string;
  portraitPath?: string | null;
}) {
  return fetchJson<CharacterCardRecord>("/character-cards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function updateCharacterCard(
  cardId: string,
  body: {
    name: string;
    libraryLabel?: string | null;
    personality: string;
    description: string;
    scenario: string;
    backstory: string;
    classId: string;
    first_message: string;
    example_messages: string;
    portraitPath?: string | null;
  }
) {
  return fetchJson<CharacterCardRecord>(`/character-cards/${cardId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function deleteCharacterCard(cardId: string) {
  return fetchJson<{ success: boolean }>(`/character-cards/${cardId}`, {
    method: "DELETE"
  });
}

export function getCampaignChatMessages(campaignId: string) {
  return fetchJson<
    Array<{
      id: string;
      campaignId: string;
      turnNumber: number | null;
      role: "user" | "char" | "narrator" | "great-sage" | "system";
      speakerId: string | null;
      content: string;
      metadataJson: string | null;
      createdAt: string;
    }>
  >(`/campaigns/${campaignId}/chat-messages`);
}

export async function createCampaign(body: CreateCampaignBody) {
  return fetchJson<{ id: string }>("/campaigns", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export async function patchCampaign(
  campaignId: string,
  body: Partial<{
    name: string;
    characterCardId: string | null;
    personaId: string | null;
    activePresetId: string | null;
  }>
) {
  return fetchJson<{
    campaign: {
      id: string;
      name: string;
      characterCardId: string | null;
      personaId: string | null;
      activePresetId: string | null;
      createdAt: string;
      updatedAt: string;
    };
    characterCard: CampaignState["characterCard"];
    persona: CampaignState["persona"];
    activePreset: CampaignState["activePreset"];
  }>(`/campaigns/${campaignId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export async function postTurnStream(
  campaignId: string,
  intent: PlayerIntent,
  options?: TurnStreamOptions
): Promise<TurnStreamResult> {
  const response = await fetch(`${API_BASE_URL}/campaigns/${campaignId}/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(intent),
    signal: options?.signal
  });

  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const errorMessage = deriveApiErrorMessage(payload, response.status);
    throw new Error(errorMessage);
  }

  if (contentType.includes("text/event-stream")) {
    return consumeTurnSse(response, options);
  }

  const payload = (await response.json().catch(() => null)) as TurnResponse | null;
  if (!payload) {
    throw new Error("Turn request returned an empty response.");
  }
  return payload;
}

export function postTurn(campaignId: string, intent: PlayerIntent) {
  return postTurnStream(campaignId, intent);
}

export function startEncounter(
  campaignId: string,
  body: { locationId: string; count?: 1 | 2 }
) {
  return fetchJson<EncounterResponse>(`/campaigns/${campaignId}/encounter`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function getQuestTemplates() {
  return fetchJson<QuestTemplate[]>("/quests");
}

export function getCampaignQuests(campaignId: string) {
  return fetchJson<CampaignQuest[]>(`/campaigns/${campaignId}/quests`);
}

export function acceptQuest(campaignId: string, questId: string) {
  return fetchJson<{
    id: string;
    questRunId: string;
    runIndex: number;
    campaignId: string;
    questTemplateId: string;
    status: "active" | "completed" | "failed";
    progressJson: string;
    createdAt: string;
    updatedAt: string;
  }>(`/campaigns/${campaignId}/quests/${questId}/accept`, {
    method: "POST"
  });
}

export function unlockSkill(campaignId: string, skillId: string) {
  return fetchJson<{
    id: string;
    campaignId: string;
    skillTemplateId: string;
    cooldownRemaining: number;
    createdAt: string;
  }>(`/campaigns/${campaignId}/skills/${skillId}/unlock`, {
    method: "POST"
  });
}

export function debugSetHp(campaignId: string, value: number) {
  return fetchJson<{ success: boolean; hpCurrent: number }>(`/campaigns/${campaignId}/debug/hp`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value })
  });
}

export function debugSetXp(campaignId: string, value: number) {
  return fetchJson<{ success: boolean; xpCurrent: number }>(`/campaigns/${campaignId}/debug/xp`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value })
  });
}

export function debugKillEnemies(campaignId: string) {
  return fetchJson<{ success: boolean; enemiesAffected: number }>(
    `/campaigns/${campaignId}/debug/kill-enemies`,
    {
      method: "POST"
    }
  );
}

export function debugCompleteQuest(campaignId: string, questId: string) {
  return fetchJson<{ success: boolean; questId: string; status: "completed" }>(
    `/campaigns/${campaignId}/debug/complete-quest`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questId })
    }
  );
}

export function debugGiveItem(campaignId: string, itemTemplateId: string, quantity: number) {
  return fetchJson<{ success: boolean; itemTemplateId: string; quantityAdded: number }>(
    `/campaigns/${campaignId}/debug/give-item`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemTemplateId, quantity })
    }
  );
}

export function activateCompanion(campaignId: string, npcId: string) {
  return fetchJson<{
    id: string;
    campaignId: string;
    npcTemplateId: string;
    isActive: boolean;
    hpCurrent: number;
    hpMax: number;
    relationshipValue: number;
  }>(`/campaigns/${campaignId}/companions/${npcId}/activate`, {
    method: "POST"
  });
}

export function deactivateCompanion(campaignId: string, npcId: string) {
  return fetchJson<{
    id: string;
    campaignId: string;
    npcTemplateId: string;
    isActive: boolean;
    hpCurrent: number;
    hpMax: number;
    relationshipValue: number;
  }>(`/campaigns/${campaignId}/companions/${npcId}/deactivate`, {
    method: "POST"
  });
}

export function talkToCompanion(campaignId: string, npcId: string) {
  return fetchJson<{
    narration: string;
    resolvedResult: ResolvedResult;
    replyRole?: "narrator" | "char";
    replySpeakerId?: string | null;
  }>(`/campaigns/${campaignId}/companions/${npcId}/talk`, {
    method: "POST"
  });
}

export function retryLastResponse(campaignId: string) {
  return fetchJson<{
    narration: string;
    replyRole: "char" | "narrator" | "great-sage" | "system";
    replySpeakerId: string | null;
    responseMessageId: string;
    selectedVariantId: string;
    selectedVariantIndex: number;
    variantCount: number;
  }>(`/campaigns/${campaignId}/writer/retry-last`, {
    method: "POST"
  });
}

export function editLastResponse(campaignId: string, content: string) {
  return fetchJson<{
    narration: string;
    replyRole: "char" | "narrator" | "great-sage" | "system";
    replySpeakerId: string | null;
    responseMessageId: string;
    selectedVariantId: string;
    selectedVariantIndex: number;
    variantCount: number;
    editedUserMessageId: string;
    editedContent: string;
  }>(`/campaigns/${campaignId}/writer/edit-last`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content })
  });
}

export function selectResponseVariant(campaignId: string, body: { variantId: string }) {
  return fetchJson<{
    narration: string;
    replyRole: "char" | "narrator" | "great-sage" | "system";
    replySpeakerId: string | null;
    responseMessageId: string;
    selectedVariantId: string;
    selectedVariantIndex: number;
    variantCount: number;
  }>(`/campaigns/${campaignId}/writer/select-variant`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function branchConversation(campaignId: string) {
  return fetchJson<{
    deferred: boolean;
    message: string;
  }>(`/campaigns/${campaignId}/writer/branch`, {
    method: "POST"
  });
}

export function invokeGreatSage(campaignId: string, query?: string) {
  return fetchJson<{
    message: string;
    role: "great-sage";
  }>(`/campaigns/${campaignId}/great-sage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query })
  });
}

export function invokeThreadSight(
  campaignId: string,
  body: {
    targetType: "enemy" | "item" | "location" | "companion";
    targetId?: string;
  }
) {
  return fetchJson<{
    title: string;
    lines: string[];
    detail: Record<string, unknown>;
  }>(`/campaigns/${campaignId}/thread-sight`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function uploadPortrait(campaignId: string, file: File) {
  const formData = new FormData();
  formData.append("portrait", file);
  return fetchJson<{ portraitUrl: string }>(`/campaigns/${campaignId}/portrait`, {
    method: "POST",
    body: formData
  });
}

export function uploadCharacterCardPortrait(cardId: string, file: File) {
  const formData = new FormData();
  formData.append("portrait", file);
  return fetchJson<{ portraitUrl: string }>(`/character-cards/${cardId}/portrait`, {
    method: "POST",
    body: formData
  });
}

export function uploadCompanionPortrait(campaignId: string, npcId: string, file: File) {
  const formData = new FormData();
  formData.append("portrait", file);
  return fetchJson<{ portraitUrl: string }>(`/campaigns/${campaignId}/companions/${npcId}/portrait`, {
    method: "POST",
    body: formData
  });
}

export async function deleteCampaign(campaignId: string): Promise<void> {
  await fetchJson<{ success: boolean }>(`/campaigns/${campaignId}`, { method: "DELETE" });
}

export async function toggleCampaignStar(campaignId: string, starred: boolean): Promise<void> {
  await fetchJson(`/campaigns/${campaignId}/favourite`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ starred })
  });
}
