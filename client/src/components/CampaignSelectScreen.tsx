
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import elliniaLogo from "../assets/ellinia-logo.png";
import type { CampaignListItem, CreateCampaignBody } from "./api";
import {
  createCampaign,
  deleteCampaign,
  getCampaignState,
  getCampaigns,
  getCharacterCards,
  getClasses,
  getPersonaProfiles,
  getPromptPresets,
  toggleCampaignStar
} from "./api";
import { CharacterLibraryPanel, type CharacterLibraryEntry } from "./CharacterLibraryPanel";
import { CharacterManagementPanel } from "./CharacterManagementPanel";
import { PersonaManagementPanel } from "./PersonaManagementPanel";
import { SettingsScreen } from "./SettingsScreen";
import { StudioDock } from "./StudioDock";
import { toPortraitUrl } from "./portraitUtils";
import { useGameStore } from "./gameStore";
import { WorkspaceDrawer } from "./WorkspaceDrawer";

type DrawerView =
  | "character-library"
  | "api-settings"
  | "preset-management"
  | "persona-management"
  | "character-management";

const initialForm: CreateCampaignBody = {
  name: "",
  characterCardId: "",
  personaId: null,
  activePresetId: null
};

function formatDate(value: string | null | undefined) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function formatRelativeTime(value: string | null | undefined) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const diffMs = date.getTime() - Date.now();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (Math.abs(diffHours) < 24) return rtf.format(diffHours, "hour");
  const diffDays = Math.round(diffHours / 24);
  return rtf.format(diffDays, "day");
}

function classBadge(classId: string | null | undefined) {
  if (!classId) return "UNK";
  const map: Record<string, string> = {
    fighter: "FTR",
    wizard: "MAG",
    rogue: "ROG",
    blacksmith: "SMI",
    cleric: "CLR",
    alchemist: "ALC",
    merchant: "MER"
  };
  return map[classId] ?? classId.slice(0, 3).toUpperCase();
}

function buildSpotlightRecap(state: Awaited<ReturnType<typeof getCampaignState>> | undefined) {
  if (!state) return "Select a thread to continue the route.";
  const turns = state.turnHistory ?? [];
  const latestTurn = turns.length > 0 ? turns[turns.length - 1] : null;
  const previousTurn = turns.length > 1 ? turns[turns.length - 2] : null;
  if (!latestTurn) {
    return "This route is waiting for its first decisive move.";
  }

  const latestNarration = latestTurn.narration.trim();
  const previousNarration = previousTurn?.narration.trim() ?? "";
  const anchor = latestNarration.length > 0 ? latestNarration : latestTurn.playerInput;
  if (!previousNarration) return anchor;
  return `${previousNarration.slice(0, 120)} ... ${anchor.slice(0, 180)}`;
}

function buildScenePreview(state: Awaited<ReturnType<typeof getCampaignState>> | undefined) {
  if (!state) return "A new route can begin as soon as you choose a thread.";
  const sceneDescription = state.sceneState?.sceneDescription?.trim() ?? "";
  if (sceneDescription.length > 0) return sceneDescription;
  const latestTurn = state.turnHistory?.length
    ? state.turnHistory[state.turnHistory.length - 1]
    : null;
  return latestTurn?.narration ?? "No scene preview available yet.";
}

export function CampaignSelectScreen() {
  const queryClient = useQueryClient();
  const enterGame = useGameStore((state) => state.enterGame);
  const newThreadRef = useRef<HTMLElement>(null);

  const [form, setForm] = useState<CreateCampaignBody>(initialForm);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [activeDrawer, setActiveDrawer] = useState<DrawerView | null>(null);
  const [deletingCampaign, setDeletingCampaign] = useState<CampaignListItem | null>(null);
  const [showAdvancedStorySettings, setShowAdvancedStorySettings] = useState(false);

  const campaignsQuery = useQuery({
    queryKey: ["campaigns"],
    queryFn: getCampaigns,
    refetchInterval: 15000
  });
  const characterCardsQuery = useQuery({
    queryKey: ["character-cards"],
    queryFn: getCharacterCards
  });
  const personasQuery = useQuery({
    queryKey: ["personas"],
    queryFn: getPersonaProfiles
  });
  const presetsQuery = useQuery({
    queryKey: ["settings", "prompt-presets"],
    queryFn: getPromptPresets
  });
  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: getClasses
  });

  const classNameById = useMemo(
    () => new Map((classesQuery.data ?? []).map((row) => [row.id, row.name] as const)),
    [classesQuery.data]
  );

  const campaigns = campaignsQuery.data ?? [];
  const characters = characterCardsQuery.data ?? [];

  const campaignsByCharacterId = useMemo(() => {
    const map = new Map<string, CampaignListItem[]>();
    for (const campaign of campaigns) {
      if (!campaign.characterCardId) continue;
      const list = map.get(campaign.characterCardId) ?? [];
      list.push(campaign);
      map.set(campaign.characterCardId, list);
    }
    for (const [key, entries] of map.entries()) {
      entries.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      map.set(key, entries);
    }
    return map;
  }, [campaigns]);

  const threadCountByCharacterId = useMemo(() => {
    const map = new Map<string, number>();
    for (const character of characters) {
      map.set(character.id, campaignsByCharacterId.get(character.id)?.length ?? 0);
    }
    return map;
  }, [characters, campaignsByCharacterId]);

  const lastUsedByCharacterId = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const character of characters) {
      const latestThread = campaignsByCharacterId.get(character.id)?.[0];
      map.set(character.id, latestThread?.updatedAt ?? character.updatedAt ?? null);
    }
    return map;
  }, [characters, campaignsByCharacterId]);

  const characterLibraryEntries = useMemo<CharacterLibraryEntry[]>(() => {
    const entries = characters.map((character) => {
      const latestThread = campaignsByCharacterId.get(character.id)?.[0] ?? null;
      return {
        id: character.id,
        name: character.name,
        libraryLabel: character.libraryLabel,
        classId: character.classId,
        portraitPath: character.portraitPath,
        description: character.description,
        threadCount: threadCountByCharacterId.get(character.id) ?? 0,
        lastUsedAt: lastUsedByCharacterId.get(character.id) ?? null,
        latestThreadName: latestThread?.name ?? null
      };
    });
    entries.sort((a, b) => new Date(b.lastUsedAt ?? 0).getTime() - new Date(a.lastUsedAt ?? 0).getTime());
    return entries;
  }, [characters, campaignsByCharacterId, threadCountByCharacterId, lastUsedByCharacterId]);
  useEffect(() => {
    if (characterLibraryEntries.length === 0) {
      setSelectedCharacterId(null);
      return;
    }
    const selectedStillExists =
      selectedCharacterId != null &&
      characterLibraryEntries.some((entry) => entry.id === selectedCharacterId);
    if (!selectedStillExists) {
      setSelectedCharacterId(characterLibraryEntries[0].id);
    }
  }, [characterLibraryEntries, selectedCharacterId]);

  useEffect(() => {
    const nextCharacterId = selectedCharacterId ?? "";
    setForm((prev) =>
      prev.characterCardId === nextCharacterId
        ? prev
        : {
            ...prev,
            characterCardId: nextCharacterId
          }
    );
  }, [selectedCharacterId]);

  const selectedCharacter =
    characterLibraryEntries.find((entry) => entry.id === selectedCharacterId) ?? null;
  const selectedCharacterCard =
    characters.find((entry) => entry.id === selectedCharacterId) ?? null;
  const selectedCharacterCampaigns = selectedCharacterId
    ? campaignsByCharacterId.get(selectedCharacterId) ?? []
    : [];
  const latestAdventure = selectedCharacterCampaigns[0] ?? null;

  const spotlightCampaignQuery = useQuery({
    queryKey: ["campaign", latestAdventure?.id],
    queryFn: () => getCampaignState(latestAdventure!.id),
    enabled: Boolean(latestAdventure?.id)
  });

  const loadMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      const state = await queryClient.fetchQuery({
        queryKey: ["campaign", campaignId],
        queryFn: () => getCampaignState(campaignId)
      });
      return { campaignId, state };
    },
    onSuccess: ({ campaignId, state }) => {
      enterGame(campaignId, state);
    }
  });

  const createMutation = useMutation({
    mutationFn: async (payload: CreateCampaignBody) => {
      const created = await createCampaign(payload);
      const state = await queryClient.fetchQuery({
        queryKey: ["campaign", created.id],
        queryFn: () => getCampaignState(created.id)
      });
      return { campaignId: created.id, state };
    },
    onSuccess: async ({ campaignId, state }) => {
      await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      enterGame(campaignId, state);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      await deleteCampaign(campaignId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      setDeletingCampaign(null);
    }
  });

  const starMutation = useMutation({
    mutationFn: async (campaign: CampaignListItem) => {
      await toggleCampaignStar(campaign.id, !(campaign.starred ?? false));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    }
  });

  const canCreate =
    form.name.trim().length > 0 && Boolean(form.characterCardId && form.characterCardId.trim().length > 0);

  const spotlightRecap = buildSpotlightRecap(spotlightCampaignQuery.data);
  const spotlightScenePreview = buildScenePreview(spotlightCampaignQuery.data);
  const spotlightLatestTurn = spotlightCampaignQuery.data?.turnHistory?.length
    ? spotlightCampaignQuery.data.turnHistory[spotlightCampaignQuery.data.turnHistory.length - 1]
    : null;
  const spotlightPhase =
    spotlightCampaignQuery.data?.phase ?? spotlightCampaignQuery.data?.sceneState?.phase ?? "town";
  const spotlightLocation =
    spotlightCampaignQuery.data?.sceneState?.locationName ??
    latestAdventure?.locationName ??
    "Unknown location";
  const spotlightTension = spotlightCampaignQuery.data?.sceneState?.inCombat
    ? "High Tension"
    : "Steady";

  const drawerTitleByView: Record<DrawerView, { title: string; subtitle: string }> = {
    "character-library": {
      title: "Character Library",
      subtitle: "Browse every card with search, labels, and thread history."
    },
    "api-settings": {
      title: "API Settings",
      subtitle: "Provider profiles and model role assignment."
    },
    "preset-management": {
      title: "Prompt Presets",
      subtitle: "Create and tune narrator system prompt presets."
    },
    "persona-management": {
      title: "Persona Management",
      subtitle: "Curate persona profiles for thread attachment."
    },
    "character-management": {
      title: "Character Management",
      subtitle: "Create, edit, and maintain your character card library."
    }
  };

  return (
    <main className="min-h-screen bg-[var(--ell-bg)] px-6 py-6 pb-24 text-[var(--ell-text)]">
      <div className="mx-auto max-w-[1600px]">
        <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="h-[calc(100vh-3rem)] rounded-2xl border border-[var(--ell-border)] bg-[var(--ell-surface)] p-4">
            <div className="mb-4 border-b border-[var(--ell-border)] pb-4">
              <img
                src={elliniaLogo}
                alt="Ellinia emblem"
                className="animate-glow h-20 w-20 object-contain"
              />
              <p className="mt-3 ell-kicker">Characters</p>
              <p className="mt-1 text-xs text-[var(--ell-text-muted)]">
                Portrait entries for playable character cards.
              </p>
            </div>

            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs text-[var(--ell-text-muted)]">
                {characterLibraryEntries.length} in library
              </p>
              <button
                type="button"
                onClick={() => setActiveDrawer("character-library")}
                className="ell-btn-secondary px-2 py-1 text-[10px] uppercase tracking-[0.12em]"
              >
                View All
              </button>
            </div>

            <div className="relative">
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-6 bg-gradient-to-b from-[var(--ell-surface)] to-transparent" />
              <div className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
                {characterLibraryEntries.map((entry) => {
                  const selected = selectedCharacterId === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedCharacterId(entry.id)}
                      className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                        selected
                          ? "border-[var(--ell-gold)] bg-[color-mix(in_srgb,var(--ell-gold)_12%,var(--ell-surface-soft))]"
                          : "border-[var(--ell-border)] bg-[var(--ell-surface-soft)] hover:border-[var(--ell-border-accent)]"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <img
                          src={toPortraitUrl(entry.portraitPath, entry.name)}
                          alt={entry.name}
                          className="h-12 w-12 rounded-full border border-[var(--ell-border-accent)] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--ell-text)]">
                            {entry.name}
                          </p>
                          <p className="truncate text-xs text-[var(--ell-text-muted)]">
                            {entry.libraryLabel ?? "No library label"}
                          </p>
                          <div className="mt-1 flex items-center justify-between text-[10px] uppercase tracking-[0.12em]">
                            <span className="text-[var(--ell-gold)]">{classBadge(entry.classId)}</span>
                            <span className="text-[var(--ell-text-muted)]">
                              {entry.threadCount} threads
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[var(--ell-text-muted)]">
                            Last used {formatRelativeTime(entry.lastUsedAt)}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
                {characterLibraryEntries.length === 0 ? (
                  <p className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-3 text-sm text-[var(--ell-text-muted)]">
                    No character cards yet. Open Character Management from the dock to create one.
                  </p>
                ) : null}
              </div>
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-6 bg-gradient-to-t from-[var(--ell-surface)] to-transparent" />
            </div>
          </aside>
          <section className="space-y-6">
            <header className="ell-panel-accent px-6 py-5">
              <p className="ell-kicker">Character Threads</p>
              <h1 className="ell-title mt-1 text-3xl">Latest Adventure</h1>
            </header>

            <div className="grid gap-6 xl:grid-cols-[1.45fr_1fr]">
              <article className="rounded-2xl border border-[var(--ell-border)] bg-[var(--ell-surface)] p-5">
                <p className="ell-kicker">Story Spotlight</p>
                {latestAdventure ? (
                  <>
                    <h2 className="ell-title mt-2 text-2xl">{latestAdventure.name}</h2>
                    <p className="mt-2 text-sm text-[var(--ell-text-soft)]">
                      {selectedCharacter?.name ?? "Unknown character"} |{" "}
                      {selectedCharacter?.libraryLabel ?? "No library label"} |{" "}
                      {classNameById.get(selectedCharacter?.classId ?? "") ??
                        selectedCharacter?.classId ??
                        "Unknown class"}
                    </p>
                    <p className="ell-prose mt-4 line-clamp-3 text-lg leading-6">{spotlightRecap}</p>
                    <p className="mt-3 line-clamp-3 text-sm text-[var(--ell-text-soft)]">
                      {spotlightScenePreview}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <span className="rounded-full border border-[var(--ell-border)] px-2 py-1 text-[11px] text-[var(--ell-text-muted)]">
                        {spotlightLocation}
                      </span>
                      <span className="rounded-full border border-[var(--ell-border)] px-2 py-1 text-[11px] text-[var(--ell-text-muted)]">
                        Updated {formatRelativeTime(latestAdventure.updatedAt)}
                      </span>
                      <span className="rounded-full border border-[var(--ell-border)] px-2 py-1 text-[11px] text-[var(--ell-text-muted)]">
                        Turn {spotlightLatestTurn?.turnNumber ?? 0}
                      </span>
                      <span className="rounded-full border border-[var(--ell-border)] px-2 py-1 text-[11px] text-[var(--ell-text-muted)]">
                        {spotlightPhase} | {spotlightTension}
                      </span>
                    </div>
                    <div className="mt-5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => loadMutation.mutate(latestAdventure.id)}
                        className="ell-btn-primary px-4 py-2 text-sm font-semibold"
                      >
                        Continue Thread
                      </button>
                      <button
                        type="button"
                        onClick={() => newThreadRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                        className="ell-btn-secondary px-4 py-2 text-sm"
                      >
                        Start New Route
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="ell-title mt-2 text-2xl">No route selected</h2>
                    <p className="mt-3 text-sm text-[var(--ell-text-soft)]">
                      Pick a character from the rail, then begin a new route with a persona and optional advanced story settings.
                    </p>
                  </>
                )}
              </article>

              <article className="rounded-2xl border border-[var(--ell-border)] bg-[var(--ell-surface)] p-5">
                <p className="ell-kicker">Character Context</p>
                {selectedCharacter ? (
                  <>
                    <div className="mt-2 flex items-start gap-3">
                      <img
                        src={toPortraitUrl(selectedCharacter.portraitPath, selectedCharacter.name)}
                        alt={selectedCharacter.name}
                        className="h-16 w-16 rounded-full border border-[var(--ell-border-accent)] object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-lg font-semibold text-[var(--ell-text)]">
                          {selectedCharacter.name}
                        </p>
                        <p className="truncate text-xs text-[var(--ell-text-muted)]">
                          {selectedCharacter.libraryLabel ?? "No library label"}
                        </p>
                        <p className="mt-1 text-[11px] uppercase tracking-[0.16em] text-[var(--ell-gold)]">
                          {classBadge(selectedCharacter.classId)}
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 line-clamp-3 text-sm text-[var(--ell-text-soft)]">
                      {selectedCharacter.description || "No flavor text available."}
                    </p>
                    <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-2">
                        <p className="text-[var(--ell-text-muted)]">Threads</p>
                        <p className="mt-1 text-sm font-semibold text-[var(--ell-text)]">
                          {selectedCharacter.threadCount}
                        </p>
                      </div>
                      <div className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-2">
                        <p className="text-[var(--ell-text-muted)]">Last Used</p>
                        <p className="mt-1 text-sm font-semibold text-[var(--ell-text)]">
                          {formatDate(selectedCharacter.lastUsedAt)}
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-[var(--ell-text-muted)]">
                      Flavor: {selectedCharacterCard?.personality || "No personality text available."}
                    </p>
                  </>
                ) : (
                  <p className="mt-3 text-sm text-[var(--ell-text-muted)]">Select a character to inspect thread context.</p>
                )}
              </article>
            </div>

            <div className="grid gap-6 xl:grid-cols-[1fr_1.25fr]">
              <article
                ref={newThreadRef}
                className="rounded-2xl border border-[var(--ell-border)] bg-[var(--ell-surface)] p-5"
              >
                <p className="ell-kicker">Start New Thread</p>
                <div className="mt-3 rounded-xl border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-3">
                  <p className="text-xs text-[var(--ell-text-muted)]">Selected Character</p>
                  <p className="mt-1 text-sm font-semibold text-[var(--ell-text)]">
                    {selectedCharacter?.name ?? "None selected"}
                  </p>
                  <p className="text-xs text-[var(--ell-text-muted)]">
                    {selectedCharacter?.libraryLabel ?? "No library label"}
                  </p>
                </div>

                <label className="mt-4 block">
                  <p className="mb-1 text-[11px] uppercase tracking-[0.16em] text-[var(--ell-text-muted)]">
                    Persona
                  </p>
                  <div className="flex gap-2">
                    <select
                      value={form.personaId ?? ""}
                      onChange={(event) =>
                        setForm((prev) => ({
                          ...prev,
                          personaId: event.target.value.trim() ? event.target.value : null
                        }))
                      }
                      className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-3 py-2 text-sm"
                    >
                      <option value="">No persona</option>
                      {(personasQuery.data ?? []).map((persona) => (
                        <option key={persona.id} value={persona.id}>
                          {persona.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setActiveDrawer("persona-management")}
                      className="ell-btn-secondary shrink-0 px-3 py-2 text-xs"
                    >
                      Manage
                    </button>
                  </div>
                </label>
                <label className="mt-3 block">
                  <p className="mb-1 text-[11px] uppercase tracking-[0.16em] text-[var(--ell-text-muted)]">
                    Thread Title
                  </p>
                  <input
                    value={form.name}
                    onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                    placeholder="Dusk at the Farrow Inn"
                    className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-3 py-2 text-sm"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setShowAdvancedStorySettings((prev) => !prev)}
                  className="mt-3 text-xs text-[var(--ell-gold)]"
                >
                  {showAdvancedStorySettings ? "Hide" : "Show"} Advanced Story Settings
                </button>
                {showAdvancedStorySettings ? (
                  <div className="mt-2 rounded-xl border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-3">
                    <label className="block">
                      <p className="mb-1 text-[11px] uppercase tracking-[0.16em] text-[var(--ell-text-muted)]">
                        Prompt Preset
                      </p>
                      <select
                        value={form.activePresetId ?? ""}
                        onChange={(event) =>
                          setForm((prev) => ({
                            ...prev,
                            activePresetId: event.target.value.trim() ? event.target.value : null
                          }))
                        }
                        className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-3 py-2 text-sm"
                      >
                        <option value="">Default preset</option>
                        {(presetsQuery.data ?? []).map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.is_default ? `${preset.name} (Default)` : preset.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={() => createMutation.mutate(form)}
                  disabled={!canCreate || createMutation.isPending}
                  className="ell-btn-primary mt-4 w-full px-4 py-2 text-sm font-semibold disabled:opacity-60"
                >
                  {createMutation.isPending ? "Starting..." : "Start New Thread"}
                </button>
              </article>

              <article className="rounded-2xl border border-[var(--ell-border)] bg-[var(--ell-surface)] p-5">
                <p className="ell-kicker">Recent Adventures</p>
                <div className="mt-3 space-y-3">
                  {selectedCharacterCampaigns.map((campaign) => {
                    const isStarred = campaign.starred ?? false;
                    return (
                      <article
                        key={campaign.id}
                        className="rounded-xl border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-base font-semibold text-[var(--ell-text)]">
                              {campaign.name}
                            </p>
                            <p className="mt-1 text-xs text-[var(--ell-text-muted)]">
                              Character: {campaign.characterName ?? "Unknown"}{" "}
                              {campaign.characterLibraryLabel ? `(${campaign.characterLibraryLabel})` : ""} |{" "}
                              Persona: {campaign.personaName ?? "No persona"} | Preset:{" "}
                              {campaign.presetName ?? "Default"}
                            </p>
                            <p className="mt-1 text-xs text-[var(--ell-text-muted)]">
                              {campaign.locationName ?? "Unknown location"} | Updated{" "}
                              {formatRelativeTime(campaign.updatedAt)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => loadMutation.mutate(campaign.id)}
                            className="ell-btn-primary shrink-0 px-3 py-1.5 text-xs font-semibold"
                          >
                            Continue
                          </button>
                        </div>
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() => starMutation.mutate(campaign)}
                            className="ell-btn-secondary px-2 py-1 text-xs"
                          >
                            {isStarred ? "Unstar" : "Star"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingCampaign(campaign)}
                            className="rounded border border-[#6A3340] bg-[#2B1316] px-2 py-1 text-xs text-[#E2A8AD]"
                          >
                            Delete
                          </button>
                        </div>
                      </article>
                    );
                  })}
                  {selectedCharacterCampaigns.length === 0 ? (
                    <p className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-3 text-sm text-[var(--ell-text-muted)]">
                      No existing threads for this character yet.
                    </p>
                  ) : null}
                </div>
              </article>
            </div>
          </section>
        </div>
      </div>

      <StudioDock
        items={[
          {
            id: "api-settings",
            label: "API",
            icon: "AP",
            active: activeDrawer === "api-settings",
            onClick: () => setActiveDrawer("api-settings")
          },
          {
            id: "preset-management",
            label: "Prompts",
            icon: "PR",
            active: activeDrawer === "preset-management",
            onClick: () => setActiveDrawer("preset-management")
          },
          {
            id: "persona-management",
            label: "Personas",
            icon: "PS",
            active: activeDrawer === "persona-management",
            onClick: () => setActiveDrawer("persona-management")
          },
          {
            id: "character-management",
            label: "Characters",
            icon: "CH",
            active: activeDrawer === "character-management",
            onClick: () => setActiveDrawer("character-management")
          }
        ]}
      />

      <WorkspaceDrawer
        open={activeDrawer !== null}
        title={activeDrawer ? drawerTitleByView[activeDrawer].title : ""}
        subtitle={activeDrawer ? drawerTitleByView[activeDrawer].subtitle : ""}
        onClose={() => setActiveDrawer(null)}
      >
        {activeDrawer === "character-library" ? (
          <CharacterLibraryPanel
            entries={characterLibraryEntries}
            selectedCharacterId={selectedCharacterId}
            onSelectCharacter={(characterId) => {
              setSelectedCharacterId(characterId);
              setActiveDrawer(null);
            }}
          />
        ) : null}

        {activeDrawer === "api-settings" ? (
          <SettingsScreen embedded initialTab="api-config" />
        ) : null}

        {activeDrawer === "preset-management" ? (
          <SettingsScreen embedded initialTab="prompts" />
        ) : null}

        {activeDrawer === "persona-management" ? (
          <PersonaManagementPanel
            selectedPersonaId={form.personaId ?? null}
            onSelectPersona={(personaId) => {
              setForm((prev) => ({ ...prev, personaId }));
            }}
            fallbackClassId={selectedCharacter?.classId ?? "fighter"}
          />
        ) : null}

        {activeDrawer === "character-management" ? (
          <CharacterManagementPanel
            selectedCharacterId={selectedCharacterId}
            onSelectCharacter={(characterId) => setSelectedCharacterId(characterId)}
            threadCountByCharacterId={threadCountByCharacterId}
            lastUsedByCharacterId={lastUsedByCharacterId}
            fallbackClassId={selectedCharacter?.classId ?? "fighter"}
          />
        ) : null}
      </WorkspaceDrawer>

      {deletingCampaign ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-md rounded-[16px] border border-[var(--ell-border)] bg-[var(--ell-surface)] p-6">
            <p className="text-sm text-[var(--ell-text)]">
              Delete thread <span className="font-semibold">{deletingCampaign.name}</span>?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingCampaign(null)}
                className="ell-btn-secondary px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(deletingCampaign.id)}
                className="rounded border border-[#6A3340] bg-[#2B1316] px-3 py-1.5 text-xs text-[#E2A8AD]"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

