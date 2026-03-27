import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { CampaignState } from "./api";
import { getCampaignState, getClasses, updatePersona } from "./api";
import { useGameStore } from "./gameStore";

type PersonaEditorProps = {
  open: boolean;
  onClose: () => void;
  campaignId: string;
  currentState: CampaignState["playerState"];
};

type PersonaFormState = {
  name: string;
  classId: string;
  personality: string;
  description: string;
  scenario: string;
  backstory: string;
};

function toFormState(player: CampaignState["playerState"]): PersonaFormState {
  return {
    name: player?.name ?? "",
    classId: player?.classId ?? "",
    personality: player?.personality ?? "",
    description: player?.description ?? "",
    scenario: player?.scenario ?? "",
    backstory: player?.backstory ?? ""
  };
}

export function PersonaEditor({ open, onClose, campaignId, currentState }: PersonaEditorProps) {
  const queryClient = useQueryClient();
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<PersonaFormState>(() => toFormState(currentState));

  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: getClasses,
    enabled: open
  });

  useEffect(() => {
    if (!open) return;
    setForm(toFormState(currentState));
    setError(null);
  }, [open, currentState]);

  const patch = useMemo(() => {
    if (!currentState) return {};
    const next: {
      name?: string;
      classId?: string;
      personality?: string;
      description?: string;
      scenario?: string;
      backstory?: string;
    } = {};

    if (form.name !== currentState.name) next.name = form.name;
    if (form.classId !== currentState.classId) next.classId = form.classId;
    if (form.personality !== currentState.personality) next.personality = form.personality;
    if (form.description !== currentState.description) next.description = form.description;
    if (form.scenario !== currentState.scenario) next.scenario = form.scenario;
    if (form.backstory !== currentState.backstory) next.backstory = form.backstory;

    return next;
  }, [form, currentState]);

  const onSave = async () => {
    if (!currentState) return;
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updatePersona(campaignId, patch);
      await queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] });
      const refreshedState = await queryClient.fetchQuery({
        queryKey: ["campaign", campaignId],
        queryFn: () => getCampaignState(campaignId)
      });
      updateCampaignState(refreshedState);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save character card.");
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/70" onClick={onClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center px-6 pb-24 pt-8">
        <div className="w-full max-w-[860px] rounded-[28px] border border-[#5A4A2A] bg-[#11141B] p-5 shadow-[0_30px_80px_rgba(0,0,0,0.55)]">
          <div className="mb-4 flex items-center justify-between border-b border-[#2A3140] pb-4">
            <h2 className="ell-title text-xl">Character Card</h2>
            <button type="button" onClick={onClose} className="ell-btn-secondary px-3 py-2">
              Close
            </button>
          </div>

          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs text-[#8E877B]">Name</span>
              <input
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-[#F2EEE6] outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs text-[#8E877B]">Class</span>
              <select
                value={form.classId}
                onChange={(event) => setForm((prev) => ({ ...prev, classId: event.target.value }))}
                className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-[#F2EEE6] outline-none"
              >
                {(classesQuery.data ?? []).map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs text-[#8E877B]">Personality</span>
              <textarea
                rows={3}
                value={form.personality}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, personality: event.target.value }))
                }
                className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-[#F2EEE6] outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs text-[#8E877B]">Description</span>
              <textarea
                rows={3}
                value={form.description}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, description: event.target.value }))
                }
                className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-[#F2EEE6] outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs text-[#8E877B]">Scenario</span>
              <textarea
                rows={3}
                value={form.scenario}
                onChange={(event) => setForm((prev) => ({ ...prev, scenario: event.target.value }))}
                className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-[#F2EEE6] outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs text-[#8E877B]">Backstory</span>
              <textarea
                rows={4}
                value={form.backstory}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, backstory: event.target.value }))
                }
                className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-[#F2EEE6] outline-none"
              />
              <span className="mt-1 block text-xs text-[#8E877B]">
                Backstory skill bonuses are set at campaign creation.
              </span>
            </label>
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="ell-btn-secondary px-3 py-2 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className="ell-btn-primary px-3 py-2 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </div>

          {error ? <p className="mt-2 text-sm text-[#E2A8AD]">{error}</p> : null}
        </div>
      </div>
    </>
  );
}

