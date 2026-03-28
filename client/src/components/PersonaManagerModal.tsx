import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createPersonaProfile,
  deletePersonaProfile,
  getClasses,
  getPersonaProfiles,
  patchCampaign,
  updatePersonaProfile,
  type PersonaProfileRecord
} from "./api";

type PersonaDraft = {
  name: string;
  personality: string;
  description: string;
  scenario: string;
  backstory: string;
  classId: string;
};

function toPersonaDraft(persona: PersonaProfileRecord | null, fallbackClassId: string): PersonaDraft {
  return {
    name: persona?.name ?? "",
    personality: persona?.personality ?? "",
    description: persona?.description ?? "",
    scenario: persona?.scenario ?? "",
    backstory: persona?.backstory ?? "",
    classId: persona?.classId ?? fallbackClassId
  };
}

export function PersonaManagerModal(props: {
  open: boolean;
  onClose: () => void;
  campaignId: string;
  attachedPersonaId: string | null;
  fallbackClassId: string;
  onRefreshCampaign: () => Promise<void>;
}) {
  const { open, onClose, campaignId, attachedPersonaId, fallbackClassId, onRefreshCampaign } = props;
  const queryClient = useQueryClient();
  const [editingPersonaId, setEditingPersonaId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<PersonaDraft>(() => toPersonaDraft(null, fallbackClassId));

  const personasQuery = useQuery({
    queryKey: ["personas"],
    queryFn: getPersonaProfiles,
    enabled: open
  });
  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: getClasses,
    enabled: open
  });
  const classNameById = useMemo(
    () => new Map((classesQuery.data ?? []).map((entry) => [entry.id, entry.name] as const)),
    [classesQuery.data]
  );

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["personas"] });
    await onRefreshCampaign();
  };

  const attachMutation = useMutation({
    mutationFn: async (personaId: string | null) => {
      await patchCampaign(campaignId, { personaId });
    },
    onSuccess: async () => {
      setError(null);
      await refreshAll();
    },
    onError: (mutationError) => {
      setError(mutationError.message);
    }
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: draft.name.trim(),
        personality: draft.personality.trim(),
        description: draft.description.trim(),
        scenario: draft.scenario.trim(),
        backstory: draft.backstory.trim(),
        classId: (draft.classId.trim() || fallbackClassId).trim()
      };
      if (
        !payload.name ||
        !payload.personality ||
        !payload.description ||
        !payload.scenario ||
        !payload.backstory
      ) {
        throw new Error("All persona fields are required.");
      }

      if (editingPersonaId) {
        await updatePersonaProfile(editingPersonaId, payload);
      } else {
        await createPersonaProfile(payload);
      }
    },
    onSuccess: async () => {
      setError(null);
      setEditingPersonaId(null);
      setDraft(toPersonaDraft(null, fallbackClassId));
      await refreshAll();
    },
    onError: (mutationError) => {
      setError(mutationError.message);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (personaId: string) => {
      await deletePersonaProfile(personaId);
    },
    onSuccess: async () => {
      setError(null);
      setEditingPersonaId(null);
      setDraft(toPersonaDraft(null, fallbackClassId));
      await refreshAll();
    },
    onError: (mutationError) => {
      setError(mutationError.message);
    }
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 py-6">
      <div className="w-full max-w-4xl rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--ell-text-muted)]">Manage Personas</p>
          <button
            type="button"
            onClick={onClose}
            className="ell-btn-secondary px-2 py-1 text-[10px] uppercase tracking-[0.12em]"
          >
            Close
          </button>
        </div>

        <div className="grid max-h-[72vh] gap-4 overflow-y-auto pr-1 lg:grid-cols-[1.2fr_1fr]">
          <section className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-3">
            <p className="mb-2 text-[11px] uppercase tracking-[0.12em] text-[var(--ell-text-muted)]">Persona Library</p>
            <div className="space-y-2">
              {(personasQuery.data ?? []).map((persona) => {
                const isAttached = attachedPersonaId === persona.id;
                return (
                  <article key={persona.id} className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] p-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--ell-text)]">{persona.name}</p>
                        <p className="text-xs text-[var(--ell-text-muted)]">
                          {classNameById.get(persona.classId) ?? persona.classId}
                        </p>
                        <p className="mt-1 line-clamp-2 text-xs text-[var(--ell-text-soft)]">{persona.description}</p>
                      </div>
                      <div className="flex flex-col gap-1">
                        <button
                          type="button"
                          disabled={isAttached || attachMutation.isPending}
                          onClick={() => attachMutation.mutate(persona.id)}
                          className="ell-btn-primary px-2 py-1 text-[10px] uppercase tracking-[0.08em] disabled:opacity-60"
                        >
                          {isAttached ? "Attached" : "Attach"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setEditingPersonaId(persona.id);
                            setDraft(toPersonaDraft(persona, fallbackClassId));
                          }}
                          className="ell-btn-secondary px-2 py-1 text-[10px] uppercase tracking-[0.08em]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => {
                            const confirmed = window.confirm(`Delete persona ${persona.name}?`);
                            if (!confirmed) return;
                            deleteMutation.mutate(persona.id);
                          }}
                          className="rounded border border-[#6A3340] bg-[#2B1316] px-2 py-1 text-[10px] uppercase tracking-[0.08em] text-[#E2A8AD] disabled:opacity-60"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}

              {(personasQuery.data ?? []).length === 0 ? (
                <p className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] p-3 text-sm text-[var(--ell-text-muted)]">
                  No persona profiles yet.
                </p>
              ) : null}
            </div>
          </section>

          <section className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-3">
            <p className="mb-2 text-[11px] uppercase tracking-[0.12em] text-[var(--ell-text-muted)]">
              {editingPersonaId ? "Edit Persona" : "Create Persona"}
            </p>
            <div className="space-y-2">
              <input
                value={draft.name}
                onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="name"
                className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-2 py-1.5 text-xs text-[var(--ell-text)]"
              />
              <select
                value={draft.classId}
                onChange={(event) => setDraft((prev) => ({ ...prev, classId: event.target.value }))}
                className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-2 py-1.5 text-xs text-[var(--ell-text)]"
              >
                <option value="">classId</option>
                {(classesQuery.data ?? []).map((classRow) => (
                  <option key={classRow.id} value={classRow.id}>
                    {classRow.name}
                  </option>
                ))}
              </select>
              <textarea
                value={draft.personality}
                onChange={(event) => setDraft((prev) => ({ ...prev, personality: event.target.value }))}
                rows={3}
                placeholder="personality"
                className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-2 py-1.5 text-xs text-[var(--ell-text)]"
              />
              <textarea
                value={draft.description}
                onChange={(event) => setDraft((prev) => ({ ...prev, description: event.target.value }))}
                rows={3}
                placeholder="description"
                className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-2 py-1.5 text-xs text-[var(--ell-text)]"
              />
              <textarea
                value={draft.scenario}
                onChange={(event) => setDraft((prev) => ({ ...prev, scenario: event.target.value }))}
                rows={3}
                placeholder="scenario"
                className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-2 py-1.5 text-xs text-[var(--ell-text)]"
              />
              <textarea
                value={draft.backstory}
                onChange={(event) => setDraft((prev) => ({ ...prev, backstory: event.target.value }))}
                rows={3}
                placeholder="backstory"
                className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-2 py-1.5 text-xs text-[var(--ell-text)]"
              />

              {error ? <p className="text-xs text-[#E2A8AD]">{error}</p> : null}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending}
                  className="ell-btn-primary px-2 py-1 text-[10px] uppercase tracking-[0.12em] disabled:opacity-60"
                >
                  {saveMutation.isPending ? "Saving..." : editingPersonaId ? "Save Persona" : "Create Persona"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPersonaId(null);
                    setDraft(toPersonaDraft(null, fallbackClassId));
                    setError(null);
                  }}
                  className="ell-btn-secondary px-2 py-1 text-[10px] uppercase tracking-[0.12em]"
                >
                  New
                </button>
                <button
                  type="button"
                  onClick={() => attachMutation.mutate(null)}
                  className="ell-btn-secondary px-2 py-1 text-[10px] uppercase tracking-[0.12em]"
                >
                  Detach
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

