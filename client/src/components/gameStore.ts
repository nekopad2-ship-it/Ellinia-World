import { create } from "zustand";
import type { CampaignState } from "./api";
import type { ResolvedResult, TurnInputMode } from "@ellinia/shared";

export type StoryEntry = {
  id: string;
  turnNumber: number;
  playerInput: string;
  narration: string;
  companionLines: string[];
};

export type TranscriptEntry = {
  id: string;
  campaignId: string;
  turnNumber: number | null;
  role: string;
  speakerId: string | null;
  content: string;
  metadataJson: string | null;
  createdAt: string;
};

type HudSection = "skills" | "crafting" | "inventory" | "quests" | "companions";

type GameState = {
  currentScreen: "campaign-select" | "game";
  campaignId: string | null;
  campaignState: CampaignState | null;
  storyEntries: StoryEntry[];
  transcriptEntries: TranscriptEntry[];
  isGameOver: boolean;
  controlsDisabled: boolean;
  isTurnProcessing: boolean;
  inputMode: TurnInputMode;
  inputModeByCampaign: Record<string, TurnInputMode>;
  inputText: string;
  sections: Record<HudSection, boolean>;
  enterGame: (campaignId: string, state: CampaignState) => void;
  leaveGameToCampaignSelect: () => void;
  updateCampaignState: (state: CampaignState) => void;
  setInputText: (value: string) => void;
  setInputMode: (mode: TurnInputMode) => void;
  clearInput: () => void;
  addStoryEntry: (
    playerInput: string,
    narration: string,
    resolvedResult?: ResolvedResult | null,
    transcriptOptions?: {
      role?: string;
      speakerId?: string | null;
    }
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

function normalizeTranscriptEntries(state: CampaignState): TranscriptEntry[] {
  if (state.chatMessages && state.chatMessages.length > 0) {
    return state.chatMessages
      .slice()
      .sort((a, b) => {
        const dateDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        if (dateDiff !== 0) return dateDiff;
        return a.id.localeCompare(b.id);
      })
      .map((entry) => ({
        id: entry.id,
        campaignId: entry.campaignId,
        turnNumber: entry.turnNumber,
        role: entry.role,
        speakerId: entry.speakerId,
        content: entry.content,
        metadataJson: entry.metadataJson,
        createdAt: entry.createdAt
      }));
  }

  const campaignId = state.campaign.id;
  return state.turnHistory
    .slice()
    .sort((a, b) => a.turnNumber - b.turnNumber)
    .flatMap((turn, index) => {
      const baseCreatedAt = `1970-01-01T00:00:${String(index).padStart(2, "0")}Z`;
      return [
        {
          id: `${turn.id}-user`,
          campaignId,
          turnNumber: turn.turnNumber,
          role: "user",
          speakerId: null,
          content: turn.playerInput,
          metadataJson: null,
          createdAt: baseCreatedAt
        },
        {
          id: `${turn.id}-narrator`,
          campaignId,
          turnNumber: turn.turnNumber,
          role: "narrator",
          speakerId: null,
          content: turn.narration,
          metadataJson: null,
          createdAt: baseCreatedAt
        }
      ] satisfies TranscriptEntry[];
    });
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

function appendTranscript(
  entries: TranscriptEntry[],
  campaignId: string | null,
  playerInput: string,
  narration: string,
  options?: {
    role?: string;
    speakerId?: string | null;
  }
) {
  if (!campaignId) return entries;
  const turnNumber = entries.reduce((maxTurn, entry) => {
    if (entry.turnNumber === null) return maxTurn;
    return Math.max(maxTurn, entry.turnNumber);
  }, 0) + 1;

  const timestamp = new Date().toISOString();
  const userEntry: TranscriptEntry = {
    id: `chat-${Date.now()}-user`,
    campaignId,
    turnNumber,
    role: "user",
    speakerId: null,
    content: playerInput,
    metadataJson: null,
    createdAt: timestamp
  };
  const narratorEntry: TranscriptEntry = {
    id: `chat-${Date.now()}-narrator`,
    campaignId,
    turnNumber,
    role: options?.role ?? "narrator",
    speakerId: options?.speakerId ?? null,
    content: narration,
    metadataJson: null,
    createdAt: timestamp
  };
  return [...entries, userEntry, narratorEntry];
}

export const useGameStore = create<GameState>((set) => ({
  currentScreen: "campaign-select",
  campaignId: null,
  campaignState: null,
  storyEntries: [],
  transcriptEntries: [],
  isGameOver: false,
  controlsDisabled: false,
  isTurnProcessing: false,
  inputMode: "free-story",
  inputModeByCampaign: {},
  inputText: "",
  sections: {
    skills: true,
    crafting: true,
    inventory: true,
    quests: true,
    companions: true
  },
  enterGame: (campaignId, state) => {
    set((current) => ({
      currentScreen: "game",
      campaignId,
      campaignState: state,
      storyEntries: normalizeStoryEntries(state),
      transcriptEntries: normalizeTranscriptEntries(state),
      isGameOver: (state.playerState?.hpCurrent ?? 0) <= 0,
      controlsDisabled: (state.playerState?.hpCurrent ?? 0) <= 0,
      inputMode: current.inputModeByCampaign[campaignId] ?? "free-story"
    }));
  },
  leaveGameToCampaignSelect: () =>
    set(() => ({
      currentScreen: "campaign-select",
      isTurnProcessing: false,
      inputText: ""
    })),
  updateCampaignState: (state) => {
    set((current) => ({
      campaignState: state,
      storyEntries:
        current.storyEntries.length === 0 ? normalizeStoryEntries(state) : current.storyEntries,
      transcriptEntries: normalizeTranscriptEntries(state),
      isGameOver: current.isGameOver || (state.playerState?.hpCurrent ?? 0) <= 0,
      controlsDisabled: current.isGameOver || (state.playerState?.hpCurrent ?? 0) <= 0
    }));
  },
  setInputText: (value) => set({ inputText: value }),
  setInputMode: (mode) =>
    set((state) => ({
      inputMode: mode,
      inputModeByCampaign: state.campaignId
        ? {
            ...state.inputModeByCampaign,
            [state.campaignId]: mode
          }
        : state.inputModeByCampaign
    })),
  clearInput: () => set({ inputText: "" }),
  addStoryEntry: (playerInput, narration, resolvedResult, transcriptOptions) =>
    set((state) => ({
      storyEntries: appendTurn(state.storyEntries, playerInput, narration, resolvedResult),
      transcriptEntries: appendTranscript(
        state.transcriptEntries,
        state.campaignId,
        playerInput,
        narration,
        transcriptOptions
      )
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
