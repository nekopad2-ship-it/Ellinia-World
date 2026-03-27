import { create } from "zustand";
import type { CampaignState } from "./api";
import type { ResolvedResult } from "@ellinia/shared";

export type StoryEntry = {
  id: string;
  turnNumber: number;
  playerInput: string;
  narration: string;
  companionLines: string[];
};

type HudSection = "skills" | "crafting" | "inventory" | "quests" | "companions";

type GameState = {
  currentScreen: "campaign-select" | "game";
  campaignId: string | null;
  campaignState: CampaignState | null;
  storyEntries: StoryEntry[];
  isGameOver: boolean;
  controlsDisabled: boolean;
  isTurnProcessing: boolean;
  inputText: string;
  sections: Record<HudSection, boolean>;
  enterGame: (campaignId: string, state: CampaignState) => void;
  updateCampaignState: (state: CampaignState) => void;
  setInputText: (value: string) => void;
  clearInput: () => void;
  addStoryEntry: (
    playerInput: string,
    narration: string,
    resolvedResult?: ResolvedResult | null
  ) => void;
  setGameOver: (value: boolean) => void;
  setTurnProcessing: (value: boolean) => void;
  toggleSection: (section: HudSection) => void;
};

function normalizeStoryEntries(state: CampaignState): StoryEntry[] {
  if (!state.turnHistory || state.turnHistory.length === 0) {
    return [];
  }

  return state.turnHistory
    .slice()
    .sort((a, b) => a.turnNumber - b.turnNumber)
    .map((turn) => ({
      resolvedResult: (() => {
        if (!turn.resolvedResultJson) return null;
        try {
          return JSON.parse(turn.resolvedResultJson) as ResolvedResult;
        } catch {
          return null;
        }
      })(),
      turn
    }))
    .map(({ turn, resolvedResult }) => ({
      id: turn.id,
      turnNumber: turn.turnNumber,
      playerInput: turn.playerInput,
      narration: turn.narration,
      companionLines: companionLinesFromResolvedResult(resolvedResult)
    }));
}

function companionLinesFromResolvedResult(resolvedResult: ResolvedResult | null | undefined) {
  if (!resolvedResult) return [] as string[];
  const lines: string[] = [];
  for (const change of resolvedResult.changes) {
    if (change.type === "companion-attack") {
      if (change.hit) {
        lines.push(
          `${String(change.companionName ?? "Companion")} strikes ${String(change.targetName ?? "the enemy")} for ${String(change.damage ?? 0)} damage`
        );
      } else {
        lines.push(
          `${String(change.companionName ?? "Companion")} lunges at ${String(change.targetName ?? "the enemy")} but misses`
        );
      }
    }
    if (change.type === "companion-support") {
      lines.push(String(change.detail ?? `${String(change.companionName ?? "Companion")} provides support`));
    }
  }
  return lines;
}

function appendTurn(
  entries: StoryEntry[],
  playerInput: string,
  narration: string,
  resolvedResult?: ResolvedResult | null
): StoryEntry[] {
  const turnNumber = entries.length + 1;
  const next: StoryEntry = {
    id: `turn-${turnNumber}-${Date.now()}`,
    turnNumber,
    playerInput,
    narration,
    companionLines: companionLinesFromResolvedResult(resolvedResult)
  };

  return [...entries, next];
}

export const useGameStore = create<GameState>((set) => ({
  currentScreen: "campaign-select",
  campaignId: null,
  campaignState: null,
  storyEntries: [],
  isGameOver: false,
  controlsDisabled: false,
  isTurnProcessing: false,
  inputText: "",
  sections: {
    skills: true,
    crafting: true,
    inventory: true,
    quests: true,
    companions: true
  },
  enterGame: (campaignId, state) => {
    set({
      currentScreen: "game",
      campaignId,
      campaignState: state,
      storyEntries: normalizeStoryEntries(state),
      isGameOver: (state.playerState?.hpCurrent ?? 0) <= 0,
      controlsDisabled: (state.playerState?.hpCurrent ?? 0) <= 0
    });
  },
  updateCampaignState: (state) => {
    set((current) => ({
      campaignState: state,
      storyEntries:
        current.storyEntries.length === 0 ? normalizeStoryEntries(state) : current.storyEntries,
      isGameOver: current.isGameOver || (state.playerState?.hpCurrent ?? 0) <= 0,
      controlsDisabled: current.isGameOver || (state.playerState?.hpCurrent ?? 0) <= 0
    }));
  },
  setInputText: (value) => set({ inputText: value }),
  clearInput: () => set({ inputText: "" }),
  addStoryEntry: (playerInput, narration, resolvedResult) =>
    set((state) => ({
      storyEntries: appendTurn(state.storyEntries, playerInput, narration, resolvedResult)
    })),
  setGameOver: (value) => set({ isGameOver: value, controlsDisabled: value }),
  setTurnProcessing: (value) => set({ isTurnProcessing: value }),
  toggleSection: (section) => {
    set((state) => ({
      sections: {
        ...state.sections,
        [section]: !state.sections[section]
      }
    }));
  }
}));
