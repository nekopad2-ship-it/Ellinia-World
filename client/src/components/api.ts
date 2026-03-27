import type { PlayerIntent, ResolvedResult } from "@ellinia/shared";
import { API_BASE_URL } from "../config";

export type CampaignListItem = {
  id: string;
  name: string;
  createdAt: string;
  starred?: boolean;
  locationName?: string | null;
  level?: number | null;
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
    createdAt: string;
    updatedAt: string;
  };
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
  questProgress: Array<{
    id: string;
    questTemplateId: string;
    status: "active" | "completed" | "failed";
    progressJson: string;
  }>;
  companionState: Array<{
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
    name: string;
    description: string;
    personality: string;
    classId: string;
    hp: number;
    ac: number;
  }>;
  sceneState: {
    id: string;
    campaignId: string;
    locationId: string;
    locationName?: string;
    locationIsSafe?: boolean;
    activeEnemiesJson: string;
    sceneDescription: string;
    inCombat: boolean;
  } | null;
  turnHistory: Array<{
    id: string;
    turnNumber: number;
    playerInput: string;
    narration: string;
    resolvedResultJson?: string;
  }>;
};

export type CreateCampaignBody = {
  name: string;
  playerName: string;
  className: string;
  personality: string;
  description: string;
  scenario: string;
  backstory: string;
};

type TurnResponse =
  | {
      resolvedResult: ResolvedResult;
      narration: string;
      success?: boolean;
      rejectionReason?: string | null;
    }
  | {
      success: false;
      rejectionReason: "death";
      narration: string;
    };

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
  questType: "kill" | "delivery" | "escort";
  objectiveJson: string;
  xpReward: number;
};

export type CampaignQuest = {
  id: string;
  campaignId: string;
  questTemplateId: string;
  status: "active" | "completed" | "failed";
  progressJson: string;
  createdAt: string;
  updatedAt: string;
  template: QuestTemplate;
};

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init);
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMessage =
      (payload as { error?: string; message?: string } | null)?.error ??
      (payload as { error?: string; message?: string } | null)?.message ??
      `Request failed with status ${response.status}`;
    throw new Error(errorMessage);
  }

  return payload as T;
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

export async function createCampaign(body: CreateCampaignBody) {
  return fetchJson<{ id: string }>("/campaigns", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export function postTurn(campaignId: string, intent: PlayerIntent) {
  return fetchJson<TurnResponse>(`/campaigns/${campaignId}/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(intent)
  });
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
  }>(`/campaigns/${campaignId}/companions/${npcId}/talk`, {
    method: "POST"
  });
}

export async function updatePersona(
  campaignId: string,
  patch: {
    name?: string;
    personality?: string;
    description?: string;
    scenario?: string;
    backstory?: string;
    classId?: string;
  }
): Promise<void> {
  await fetchJson(`/campaigns/${campaignId}/persona`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch)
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
