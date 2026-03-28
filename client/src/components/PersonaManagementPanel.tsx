import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createPersonaProfile,
  deletePersonaProfile,
  getClasses,
  getPersonaProfiles,
  updatePersonaProfile
} from "./api";

type PersonaDraft = {
  name: string;
  personality: string;
  description: string;
  scenario: string;
  backstory: string;
  classId: string;
};

function toDraft(
  fallbackClassId: string,
  value?: Partial<PersonaDraft> | null
): PersonaDraft {
  return {
    name: value?.name ?? "",
    personality: value?.personality ?? "",
    description: value?.description ?? "",
    scenario: value?.scenario ?? "",
    backstory: value?.backstory ?? "",
    classId: value?.classId ?? fallbackClassId
  };
}

export function PersonaManagementPanel(props: {
  selectedPersonaId: string | null;
  onSelectPersona: (personaId: string | null) => void;
  fallbackClassId: string;
}) {
  const { selectedPersonaId, onSelectPersona, fallbackClassId } = props;
  const queryClient = useQueryClient();
  const [editingPersonaId, setEditingPersonaId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PersonaDraft>(toDraft(fallbackClassId));
  const [error, setError] = useState<string | null>(null);

  const personasQuery = useQuery({
    queryKey: ["personas"],
    queryFn: getPersonaProfiles
  });
  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: getClasses
  });

  const classNameById = useMemo(
    () => new Map((classesQuery.data ?? []).map((row) => [row.id, row.name] as const)),
    [classesQuery.data]
  );

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["personas"] });
  };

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
      setDraft(toDraft(fallbackClassId));
      await refresh();
    },
    onError: (mutationError) => {
      setError(mutationError.message);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: deletePersonaProfile,
    onSuccess: async () => {
      setError(null);
      setEditingPersonaId(null);
      setDraft(toDraft(fallbackClassId));
      await refresh();
    },
    onError: (mutationError) => {
      setError(mutationError.message);
    }
  });

  return (
    <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
      <article className="rounded-xl border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-4">
        <p className="ell-kicker mb-2">Persona Library</p>
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onSelectPersona(null)}
            className={`w-full rounded border px-3 py-2 text-left text-xs ${
              selectedPersonaId === null
                ? "border-[var(--ell-gold)] text-[var(--ell-gold)]"
                : "border-[var(--ell-border)] text-[var(--ell-text-soft)]"
            }`}
          >
            No persona attached
          </button>
          {(personasQuery.data ?? []).map((persona) => {
            const selected = selectedPersonaId === persona.id;
            return (
              <article
                key={persona.id}
                className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{persona.name}</p>
                    <p className="text-xs text-[var(--ell-text-muted)]">
                      {classNameById.get(persona.classId) ?? persona.classId}
                    </p>
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--ell-text-soft)]">
                      {persona.description}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectPersona(selected ? null : persona.id)}
                      className="ell-btn-primary px-2 py-1 text-[10px]"
                    >
                      {selected ? "Attached" : "Use"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setEditingPersonaId(persona.id);
                        setDraft(
                          toDraft(fallbackClassId, {
                            name: persona.name,
                            personality: persona.personality,
                            description: persona.description,
                            scenario: persona.scenario,
                            backstory: persona.backstory,
                            classId: persona.classId
                          })
                        );
                      }}
                      className="ell-btn-secondary px-2 py-1 text-[10px]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const confirmed = window.confirm(`Delete persona ${persona.name}?`);
                        if (!confirmed) return;
                        deleteMutation.mutate(persona.id);
                      }}
                      className="rounded border border-[#6A3340] bg-[#2B1316] px-2 py-1 text-[10px] text-[#E2A8AD]"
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
              No personas created yet.
            </p>
          ) : null}
        </div>
      </article>

      <article className="rounded-xl border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-4">
        <p className="ell-kicker mb-2">{editingPersonaId ? "Edit Persona" : "Create Persona"}</p>
        <div className="space-y-2">
          <input
            value={draft.name}
            onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
            placeholder="Persona name"
            className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-3 py-2 text-sm"
          />
          <select
            value={draft.classId}
            onChange={(event) => setDraft((prev) => ({ ...prev, classId: event.target.value }))}
            className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-3 py-2 text-sm"
          >
            <option value="">Select class</option>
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
            placeholder="Personality"
            className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-3 py-2 text-sm"
          />
          <textarea
            value={draft.description}
            onChange={(event) => setDraft((prev) => ({ ...prev, description: event.target.value }))}
            rows={3}
            placeholder="Description"
            className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-3 py-2 text-sm"
          />
          <textarea
            value={draft.scenario}
            onChange={(event) => setDraft((prev) => ({ ...prev, scenario: event.target.value }))}
            rows={3}
            placeholder="Scenario"
            className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-3 py-2 text-sm"
          />
          <textarea
            value={draft.backstory}
            onChange={(event) => setDraft((prev) => ({ ...prev, backstory: event.target.value }))}
            rows={3}
            placeholder="Backstory"
            className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-3 py-2 text-sm"
          />
          {error ? <p className="text-xs text-[#E2A8AD]">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
              className="ell-btn-primary px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
            >
              {saveMutation.isPending ? "Saving..." : editingPersonaId ? "Save Persona" : "Create Persona"}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingPersonaId(null);
                setDraft(toDraft(fallbackClassId));
                setError(null);
              }}
              className="ell-btn-secondary px-3 py-1.5 text-xs"
            >
              New
            </button>
          </div>
        </div>
      </article>
    </section>
  );
}
