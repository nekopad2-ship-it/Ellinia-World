import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createPersonaProfile,
  getCampaignState,
  getPersonaProfiles,
  patchCampaign,
  updatePersonaProfile
} from "./api";
import { CollapsibleSection } from "./CollapsibleSection";
import { useGameStore } from "./gameStore";

type PersonaDraft = {
  name: string;
  description: string;
  appearance: string;
};

function toDraft(persona: {
  name: string;
  description: string;
  personality: string;
} | null): PersonaDraft {
  return {
    name: persona?.name ?? "",
    description: persona?.description ?? "",
    appearance: persona?.personality ?? ""
  };
}

export function PersonaSidebarPanel() {
  const queryClient = useQueryClient();
  const campaignId = useGameStore((state) => state.campaignId);
  const campaignState = useGameStore((state) => state.campaignState);
  const controlsDisabled = useGameStore((state) => state.controlsDisabled);
  const isTurnProcessing = useGameStore((state) => state.isTurnProcessing);
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);
  const sections = useGameStore((state) => state.sections);
  const toggleSection = useGameStore((state) => state.toggleSection);

  const attachedPersona = campaignState?.persona ?? null;
  const [draft, setDraft] = useState<PersonaDraft>(() => toDraft(attachedPersona));
  const [error, setError] = useState<string | null>(null);

  const personasQuery = useQuery({
    queryKey: ["personas"],
    queryFn: getPersonaProfiles,
    enabled: Boolean(campaignId)
  });

  useEffect(() => {
    setDraft(toDraft(attachedPersona));
    setError(null);
  }, [attachedPersona]);

  const patch = useMemo(() => {
    if (!attachedPersona) return {};
    const next: { name?: string; description?: string; personality?: string } = {};
    if (draft.name !== attachedPersona.name) next.name = draft.name;
    if (draft.description !== attachedPersona.description) next.description = draft.description;
    if (draft.appearance !== attachedPersona.personality) next.personality = draft.appearance;
    return next;
  }, [draft, attachedPersona]);

  const refreshCampaign = async () => {
    if (!campaignId) return;
    await queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] });
    await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    await queryClient.invalidateQueries({ queryKey: ["personas"] });
    const refreshed = await queryClient.fetchQuery({
      queryKey: ["campaign", campaignId],
      queryFn: () => getCampaignState(campaignId)
    });
    updateCampaignState(refreshed);
  };

  const attachMutation = useMutation({
    mutationFn: async (personaId: string | null) => {
      if (!campaignId) throw new Error("Campaign is not loaded.");
      await patchCampaign(campaignId, { personaId });
    },
    onSuccess: async () => {
      setError(null);
      await refreshCampaign();
    },
    onError: (mutationError) => {
      setError(mutationError instanceof Error ? mutationError.message : "Failed to attach persona.");
    }
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!campaignId) throw new Error("Campaign is not loaded.");
      const classId =
        campaignState?.playerState?.classId ??
        campaignState?.characterCard?.classId ??
        "fighter";

      if (attachedPersona) {
        if (Object.keys(patch).length === 0) return;
        await updatePersonaProfile(attachedPersona.id, patch);
        return;
      }

      const created = await createPersonaProfile({
        name: draft.name.trim() || "Player",
        personality: draft.appearance.trim() || "Reserved and attentive.",
        description: draft.description.trim() || "A traveler at the edge of an unfamiliar road.",
        scenario: "A roleplay thread profile.",
        backstory: "Unwritten history.",
        classId
      });
      await patchCampaign(campaignId, { personaId: created.id });
    },
    onSuccess: async () => {
      setError(null);
      await refreshCampaign();
    },
    onError: (mutationError) => {
      setError(mutationError instanceof Error ? mutationError.message : "Failed to save persona.");
    }
  });

  return (
    <CollapsibleSection
      title="Persona"
      isOpen={sections.persona}
      onToggle={() => toggleSection("persona")}
    >
      <div className="space-y-3">
        <p className="text-xs text-[#8E877B]">
          Persona is attached per campaign thread and managed from reusable persona profiles.
        </p>

        <label className="block space-y-1">
          <span className="text-xs uppercase tracking-[0.12em] text-[#8E877B]">
            Attached Persona
          </span>
          <select
            value={attachedPersona?.id ?? ""}
            onChange={(event) =>
              attachMutation.mutate(event.target.value.trim() ? event.target.value : null)
            }
            disabled={controlsDisabled || isTurnProcessing || attachMutation.isPending}
            className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-sm text-[#F2EEE6] outline-none"
          >
            <option value="">No persona</option>
            {(personasQuery.data ?? []).map((persona) => (
              <option key={persona.id} value={persona.id}>
                {persona.name}
              </option>
            ))}
          </select>
        </label>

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
            onChange={(event) => setDraft((prev) => ({ ...prev, description: event.target.value }))}
            className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-sm text-[#F2EEE6] outline-none"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs uppercase tracking-[0.12em] text-[#8E877B]">Appearance</span>
          <textarea
            rows={3}
            value={draft.appearance}
            onChange={(event) => setDraft((prev) => ({ ...prev, appearance: event.target.value }))}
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
              (attachedPersona ? Object.keys(patch).length === 0 : false)
            }
            onClick={() => saveMutation.mutate()}
            className="ell-btn-primary px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
          >
            {saveMutation.isPending
              ? "Saving..."
              : attachedPersona
                ? "Save Persona"
                : "Create + Attach Persona"}
          </button>
          <button
            type="button"
            disabled={saveMutation.isPending}
            onClick={() => setDraft(toDraft(attachedPersona))}
            className="ell-btn-secondary px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
          >
            Reset
          </button>
        </div>

        {error ? <p className="text-xs text-[#E2A8AD]">{error}</p> : null}
      </div>
    </CollapsibleSection>
  );
}
