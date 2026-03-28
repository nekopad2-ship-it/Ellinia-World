import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DebugPanel } from "./DebugPanel";
import { HudPanel } from "./HudPanel";
import { InputArea } from "./InputArea";
import { PersonaManagerModal } from "./PersonaManagerModal";
import { QuestBoard } from "./QuestBoard";
import { StoryFeed } from "./StoryFeed";
import {
  getCampaignState,
  getCharacterCards,
  getClasses,
  getPersonaProfiles,
  getPromptPresets,
  patchCampaign,
  updateCharacterCard,
  uploadCharacterCardPortrait
} from "./api";
import { toPortraitUrl, validatePortraitFile } from "./portraitUtils";
import { useGameStore } from "./gameStore";

type CharacterDraft = {
  name: string;
  libraryLabel: string;
  personality: string;
  description: string;
  scenario: string;
  backstory: string;
  classId: string;
  first_message: string;
  example_messages: string;
};

export default function GameScreen() {
  const queryClient = useQueryClient();
  const campaignId = useGameStore((state) => state.campaignId);
  const campaignState = useGameStore((state) => state.campaignState);
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);
  const leaveGameToCampaignSelect = useGameStore((state) => state.leaveGameToCampaignSelect);
  const controlsDisabled = useGameStore((state) => state.controlsDisabled);
  const isTurnProcessing = useGameStore((state) => state.isTurnProcessing);
  const locationId = useGameStore((state) => state.campaignState?.sceneState?.locationId ?? null);

  const [isQuestBoardOpen, setQuestBoardOpen] = useState(false);
  const [isChangeCharacterOpen, setChangeCharacterOpen] = useState(false);
  const [isEditCharacterOpen, setEditCharacterOpen] = useState(false);
  const [isPersonaManagerOpen, setPersonaManagerOpen] = useState(false);
  const [characterError, setCharacterError] = useState<string | null>(null);
  const [characterDraft, setCharacterDraft] = useState<CharacterDraft | null>(null);
  const [pendingPortraitFile, setPendingPortraitFile] = useState<File | null>(null);
  const [pendingPortraitPreview, setPendingPortraitPreview] = useState<string | null>(null);
  const portraitInputRef = useRef<HTMLInputElement>(null);

  const threadCharacter = campaignState?.characterCard ?? null;
  const attachedPersona = campaignState?.persona ?? null;
  const activePreset = campaignState?.activePreset ?? null;
  const characterName = threadCharacter?.name ?? "Unassigned Character";
  const canVisitQuestBoard =
    locationId === "loc-henesys-market" || locationId === "adventurers-guild";
  const fallbackPersonaClassId =
    attachedPersona?.classId ?? threadCharacter?.classId ?? campaignState?.playerState?.classId ?? "fighter";

  const refreshCampaignState = async () => {
    if (!campaignId) return;
    await queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] });
    await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    const refreshedState = await queryClient.fetchQuery({
      queryKey: ["campaign", campaignId],
      queryFn: () => getCampaignState(campaignId)
    });
    updateCampaignState(refreshedState);
  };

  const characterCardsQuery = useQuery({
    queryKey: ["character-cards"],
    queryFn: getCharacterCards,
    enabled: Boolean(campaignId)
  });
  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: getClasses,
    enabled: Boolean(campaignId)
  });
  const promptPresetsQuery = useQuery({
    queryKey: ["settings", "prompt-presets"],
    queryFn: getPromptPresets,
    enabled: Boolean(campaignId)
  });
  const personasQuery = useQuery({
    queryKey: ["personas"],
    queryFn: getPersonaProfiles,
    enabled: Boolean(campaignId)
  });
  const classNameById = useMemo(
    () => new Map((classesQuery.data ?? []).map((row) => [row.id, row.name] as const)),
    [classesQuery.data]
  );

  const patchMutation = useMutation({
    mutationFn: async (body: Partial<{ characterCardId: string | null; personaId: string | null; activePresetId: string | null }>) => {
      if (!campaignId) throw new Error("No campaign loaded.");
      await patchCampaign(campaignId, body);
    },
    onSuccess: async () => {
      setCharacterError(null);
      await refreshCampaignState();
    },
    onError: (error) => {
      setCharacterError(error.message);
    }
  });

  const updateCharacterMutation = useMutation({
    mutationFn: async () => {
      if (!threadCharacter || !characterDraft) throw new Error("Character edit state is missing.");
      const payload = {
        name: characterDraft.name.trim(),
        libraryLabel: characterDraft.libraryLabel.trim() || null,
        personality: characterDraft.personality.trim(),
        description: characterDraft.description.trim(),
        scenario: characterDraft.scenario.trim(),
        backstory: characterDraft.backstory.trim(),
        classId: characterDraft.classId.trim(),
        first_message: characterDraft.first_message,
        example_messages: characterDraft.example_messages
      };
      if (!payload.name || !payload.personality || !payload.description || !payload.scenario || !payload.backstory || !payload.classId) {
        throw new Error("All character fields are required.");
      }

      let portraitPath: string | undefined = undefined;
      if (pendingPortraitFile) {
        const uploaded = await uploadCharacterCardPortrait(threadCharacter.id, pendingPortraitFile);
        portraitPath = uploaded.portraitUrl;
      }

      await updateCharacterCard(threadCharacter.id, {
        ...payload,
        ...(portraitPath !== undefined ? { portraitPath } : {})
      });
    },
    onSuccess: async () => {
      setCharacterError(null);
      setPendingPortraitFile(null);
      setPendingPortraitPreview(null);
      setEditCharacterOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["character-cards"] });
      await refreshCampaignState();
    },
    onError: (error) => {
      setCharacterError(error.message);
    }
  });

  const openEditCharacter = () => {
    if (!threadCharacter) return;
    setCharacterError(null);
    setPendingPortraitFile(null);
    setPendingPortraitPreview(null);
    setCharacterDraft({
      name: threadCharacter.name,
      libraryLabel: threadCharacter.libraryLabel ?? "",
      personality: threadCharacter.personality,
      description: threadCharacter.description,
      scenario: threadCharacter.scenario,
      backstory: threadCharacter.backstory,
      classId: threadCharacter.classId,
      first_message: threadCharacter.first_message,
      example_messages: threadCharacter.example_messages
    });
    setEditCharacterOpen(true);
  };

  return (
    <div style={{ position: "relative" }}>
      <div className="flex h-screen overflow-hidden bg-[var(--ell-bg)] text-[var(--ell-text)]">
        <aside className="h-full w-[320px] shrink-0 overflow-y-auto border-r border-[var(--ell-border)] bg-[var(--ell-bg)] p-4">
          <button
            type="button"
            onClick={leaveGameToCampaignSelect}
            className="mb-4 inline-flex items-center gap-2 rounded-full border border-[var(--ell-gold)] px-3 py-1.5 text-sm text-[var(--ell-gold)]"
          >
            <span aria-hidden>{"\u2190"}</span>
            <span>Back</span>
          </button>

          <section className="ell-panel mb-4 p-4">
            <p className="ell-kicker mb-2">Character</p>
            <div className="flex items-start gap-3">
              <img src={toPortraitUrl(threadCharacter?.portraitPath, characterName)} alt={characterName} className="h-16 w-16 rounded-full border border-[var(--ell-border-accent)] object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{characterName}</p>
                <p className="truncate text-[11px] text-[var(--ell-text-muted)]">
                  {threadCharacter?.libraryLabel ?? "No library label"}
                </p>
                <p className="mt-1 line-clamp-3 text-xs text-[var(--ell-text-soft)]">{threadCharacter?.description || "No description available."}</p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={openEditCharacter} disabled={!threadCharacter} className="ell-btn-secondary flex-1 px-3 py-1.5 text-xs font-semibold disabled:opacity-60">Edit Character</button>
              <button type="button" onClick={() => setChangeCharacterOpen(true)} className="ell-btn-secondary flex-1 px-3 py-1.5 text-xs font-semibold">Change Character</button>
            </div>
          </section>

          <section className="ell-panel mb-4 p-4">
            <p className="ell-kicker mb-2">Persona</p>
            <p className="mb-2 text-sm">{attachedPersona?.name ?? "No persona"}</p>
            <select
              value={attachedPersona?.id ?? ""}
              onChange={(event) => patchMutation.mutate({ personaId: event.target.value.trim() ? event.target.value : null })}
              disabled={controlsDisabled || isTurnProcessing || patchMutation.isPending}
              className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-3 py-2 text-sm"
            >
              <option value="">No persona</option>
              {(personasQuery.data ?? []).map((persona) => (
                <option key={persona.id} value={persona.id}>{persona.name}</option>
              ))}
            </select>
            <button type="button" onClick={() => setPersonaManagerOpen(true)} className="ell-btn-secondary mt-2 w-full px-3 py-1.5 text-xs font-semibold">Manage Personas</button>
          </section>

          <section className="ell-panel mb-4 p-4">
            <p className="ell-kicker mb-2">Prompt Preset</p>
            <select
              value={activePreset?.id ?? ""}
              onChange={(event) => patchMutation.mutate({ activePresetId: event.target.value.trim() ? event.target.value : null })}
              disabled={controlsDisabled || isTurnProcessing || patchMutation.isPending || promptPresetsQuery.isLoading}
              className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-3 py-2 text-sm"
            >
              <option value="">Default (Hardcoded)</option>
              {(promptPresetsQuery.data ?? []).map((preset) => (
                <option key={preset.id} value={preset.id}>{preset.is_default ? `${preset.name} (Default)` : preset.name}</option>
              ))}
            </select>
          </section>

          {canVisitQuestBoard ? (
            <button type="button" onClick={() => setQuestBoardOpen(true)} disabled={controlsDisabled || isTurnProcessing} className="ell-btn-primary w-full px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] disabled:opacity-50">Visit Quest Board</button>
          ) : null}
          {characterError ? <p className="mt-3 text-xs text-[#E2A8AD]">{characterError}</p> : null}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="border-b border-[var(--ell-border)] px-6 py-4">
            <div className="flex items-center justify-between gap-3">
              <h1 className="ell-title text-lg text-[var(--ell-gold)]">{characterName}</h1>
              <div className="flex items-center gap-2">
                <span className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-0.5 text-[11px] text-[var(--ell-text-soft)]">Persona: {attachedPersona?.name ?? "None"}</span>
                <span className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-0.5 text-[11px] text-[var(--ell-text-soft)]">Preset: {activePreset?.name ?? "Default"}</span>
              </div>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4"><StoryFeed /></div>
          <div className="shrink-0"><InputArea /></div>
        </div>

        <div className="h-full w-[380px] shrink-0 overflow-y-auto border-l border-[var(--ell-border)] bg-[var(--ell-bg)]"><HudPanel /></div>
      </div>

      {campaignId ? <QuestBoard campaignId={campaignId} open={isQuestBoardOpen} onClose={() => setQuestBoardOpen(false)} /> : null}

      {isChangeCharacterOpen ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4 py-6">
          <div className="w-full max-w-2xl rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--ell-text-muted)]">Change Character</p>
              <button type="button" onClick={() => setChangeCharacterOpen(false)} className="ell-btn-secondary px-2 py-1 text-[10px] uppercase tracking-[0.12em]">Close</button>
            </div>
            <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
              {(characterCardsQuery.data ?? []).map((card) => (
                <article key={card.id} className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <img src={toPortraitUrl(card.portraitPath, card.name)} alt={card.name} className="h-10 w-10 rounded-full border border-[var(--ell-border-accent)] object-cover" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{card.name}</p>
                        <p className="truncate text-[11px] text-[var(--ell-text-muted)]">
                          {card.libraryLabel ?? "No library label"}
                        </p>
                        <p className="text-xs text-[var(--ell-text-muted)]">{classNameById.get(card.classId) ?? card.classId}</p>
                      </div>
                    </div>
                    <button type="button" disabled={threadCharacter?.id === card.id || patchMutation.isPending} onClick={() => { patchMutation.mutate({ characterCardId: card.id }); setChangeCharacterOpen(false); }} className="ell-btn-primary px-3 py-1.5 text-xs font-semibold disabled:opacity-60">{threadCharacter?.id === card.id ? "Current" : "Select"}</button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {isEditCharacterOpen && characterDraft ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4 py-6">
          <div className="w-full max-w-3xl rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--ell-text-muted)]">Edit Character</p>
              <button type="button" onClick={() => setEditCharacterOpen(false)} className="ell-btn-secondary px-2 py-1 text-[10px] uppercase tracking-[0.12em]">Close</button>
            </div>
            <div className="max-h-[70vh] space-y-2 overflow-y-auto pr-1">
              <div className="mb-1 flex items-center gap-3">
                <img src={pendingPortraitPreview ?? toPortraitUrl(threadCharacter?.portraitPath, characterDraft.name || "Character")} alt="Character portrait preview" className="h-14 w-14 rounded-full border border-[var(--ell-border-accent)] object-cover" />
                <button type="button" onClick={() => portraitInputRef.current?.click()} className="ell-btn-secondary px-3 py-1.5 text-xs font-semibold">Upload Image</button>
                <input ref={portraitInputRef} type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; const validationError = validatePortraitFile(file); if (validationError) { setCharacterError(validationError); event.target.value = ""; return; } setPendingPortraitFile(file); setPendingPortraitPreview(URL.createObjectURL(file)); setCharacterError(null); event.target.value = ""; }} />
              </div>
              <input value={characterDraft.name} onChange={(event) => setCharacterDraft((prev) => (prev ? { ...prev, name: event.target.value } : prev))} placeholder="name" className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-1.5 text-xs" />
              <input value={characterDraft.libraryLabel} onChange={(event) => setCharacterDraft((prev) => (prev ? { ...prev, libraryLabel: event.target.value } : prev))} placeholder="library label" className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-1.5 text-xs" />
              <select value={characterDraft.classId} onChange={(event) => setCharacterDraft((prev) => (prev ? { ...prev, classId: event.target.value } : prev))} className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-1.5 text-xs">
                <option value="">classId</option>
                {(classesQuery.data ?? []).map((classRow) => (<option key={classRow.id} value={classRow.id}>{classRow.name}</option>))}
              </select>
              <textarea value={characterDraft.personality} onChange={(event) => setCharacterDraft((prev) => (prev ? { ...prev, personality: event.target.value } : prev))} rows={3} placeholder="personality" className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-1.5 text-xs" />
              <textarea value={characterDraft.description} onChange={(event) => setCharacterDraft((prev) => (prev ? { ...prev, description: event.target.value } : prev))} rows={3} placeholder="description" className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-1.5 text-xs" />
              <textarea value={characterDraft.scenario} onChange={(event) => setCharacterDraft((prev) => (prev ? { ...prev, scenario: event.target.value } : prev))} rows={3} placeholder="scenario" className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-1.5 text-xs" />
              <textarea value={characterDraft.backstory} onChange={(event) => setCharacterDraft((prev) => (prev ? { ...prev, backstory: event.target.value } : prev))} rows={3} placeholder="backstory" className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-1.5 text-xs" />
              <textarea value={characterDraft.first_message} onChange={(event) => setCharacterDraft((prev) => (prev ? { ...prev, first_message: event.target.value } : prev))} rows={3} placeholder="first_message" className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-1.5 text-xs" />
              <textarea value={characterDraft.example_messages} onChange={(event) => setCharacterDraft((prev) => (prev ? { ...prev, example_messages: event.target.value } : prev))} rows={6} placeholder="example_messages" className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-2 py-1.5 font-mono text-xs" />
              {characterError ? <p className="text-xs text-[#E2A8AD]">{characterError}</p> : null}
              <div className="flex items-center gap-2 pt-1"><button type="button" onClick={() => updateCharacterMutation.mutate()} disabled={updateCharacterMutation.isPending} className="ell-btn-primary px-2 py-1 text-[10px] uppercase tracking-[0.12em] disabled:opacity-60">{updateCharacterMutation.isPending ? "Saving..." : "Save Character"}</button></div>
            </div>
          </div>
        </div>
      ) : null}

      {campaignId ? (
        <PersonaManagerModal
          open={isPersonaManagerOpen}
          onClose={() => setPersonaManagerOpen(false)}
          campaignId={campaignId}
          attachedPersonaId={attachedPersona?.id ?? null}
          fallbackClassId={fallbackPersonaClassId}
          onRefreshCampaign={refreshCampaignState}
        />
      ) : null}

      <DebugPanel />
    </div>
  );
}

export { GameScreen };
