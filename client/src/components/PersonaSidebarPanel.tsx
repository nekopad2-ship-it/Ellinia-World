import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getCampaignState, updatePersona } from "./api";
import { CollapsibleSection } from "./CollapsibleSection";
import { useGameStore } from "./gameStore";

type PersonaDraft = {
  name: string;
  description: string;
  appearance: string;
};

function toDraft(player: {
  name: string;
  description: string;
  personality: string;
} | null): PersonaDraft {
  return {
    name: player?.name ?? "",
    description: player?.description ?? "",
    appearance: player?.personality ?? ""
  };
}

export function PersonaSidebarPanel() {
  const queryClient = useQueryClient();
  const campaignId = useGameStore((state) => state.campaignId);
  const playerState = useGameStore((state) => state.campaignState?.playerState ?? null);
  const controlsDisabled = useGameStore((state) => state.controlsDisabled);
  const isTurnProcessing = useGameStore((state) => state.isTurnProcessing);
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);
  const sections = useGameStore((state) => state.sections);
  const toggleSection = useGameStore((state) => state.toggleSection);

  const [draft, setDraft] = useState<PersonaDraft>(() => toDraft(playerState));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(toDraft(playerState));
    setError(null);
  }, [playerState]);

  const patch = useMemo(() => {
    if (!playerState) return {};
    const next: { name?: string; description?: string; personality?: string } = {};
    if (draft.name !== playerState.name) next.name = draft.name;
    if (draft.description !== playerState.description) next.description = draft.description;
    if (draft.appearance !== playerState.personality) next.personality = draft.appearance;
    return next;
  }, [draft, playerState]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!campaignId) throw new Error("Campaign is not loaded.");
      if (Object.keys(patch).length === 0) return;
      await updatePersona(campaignId, patch);
      await queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] });
      const refreshed = await queryClient.fetchQuery({
        queryKey: ["campaign", campaignId],
        queryFn: () => getCampaignState(campaignId)
      });
      updateCampaignState(refreshed);
    },
    onError: (mutationError) => {
      setError(mutationError instanceof Error ? mutationError.message : "Failed to save persona.");
    },
    onSuccess: () => {
      setError(null);
    }
  });

  return (
    <CollapsibleSection
      title="Persona"
      isOpen={sections.persona}
      onToggle={() => toggleSection("persona")}
    >
      {playerState ? (
        <div className="space-y-3">
          <p className="text-xs text-[#8E877B]">
            Personal profile for this campaign only. Style it like an ST/character card persona.
          </p>

          <label className="block space-y-1">
            <span className="text-xs uppercase tracking-[0.12em] text-[#8E877B]">Player Name</span>
            <input
              value={draft.name}
              onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
              className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-sm text-[#F2EEE6] outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs uppercase tracking-[0.12em] text-[#8E877B]">Description</span>
            <textarea
              rows={3}
              value={draft.description}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, description: event.target.value }))
              }
              className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-sm text-[#F2EEE6] outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs uppercase tracking-[0.12em] text-[#8E877B]">Appearance</span>
            <textarea
              rows={3}
              value={draft.appearance}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, appearance: event.target.value }))
              }
              className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-sm text-[#F2EEE6] outline-none"
            />
          </label>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={
                controlsDisabled ||
                isTurnProcessing ||
                saveMutation.isPending ||
                Object.keys(patch).length === 0
              }
              onClick={() => saveMutation.mutate()}
              className="ell-btn-primary px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
            >
              {saveMutation.isPending ? "Saving..." : "Save Persona"}
            </button>
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => setDraft(toDraft(playerState))}
              className="ell-btn-secondary px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
            >
              Reset
            </button>
          </div>

          {error ? <p className="text-xs text-[#E2A8AD]">{error}</p> : null}
        </div>
      ) : (
        <p className="text-sm text-[#8E877B]">Persona unavailable until campaign state loads.</p>
      )}
    </CollapsibleSection>
  );
}
