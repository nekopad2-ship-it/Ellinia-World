import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createCharacterCard,
  deleteCharacterCard,
  getCharacterCards,
  getClasses,
  updateCharacterCard,
  uploadCharacterCardPortrait
} from "./api";
import { toPortraitUrl, validatePortraitFile } from "./portraitUtils";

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

function classBadge(classId: string) {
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

function toDraft(
  fallbackClassId: string,
  entry?: {
    name: string;
    libraryLabel: string | null;
    personality: string;
    description: string;
    scenario: string;
    backstory: string;
    classId: string;
    first_message: string;
    example_messages: string;
  } | null
): CharacterDraft {
  return {
    name: entry?.name ?? "",
    libraryLabel: entry?.libraryLabel ?? "",
    personality: entry?.personality ?? "",
    description: entry?.description ?? "",
    scenario: entry?.scenario ?? "",
    backstory: entry?.backstory ?? "",
    classId: entry?.classId ?? fallbackClassId,
    first_message: entry?.first_message ?? "",
    example_messages: entry?.example_messages ?? ""
  };
}

export function CharacterManagementPanel(props: {
  selectedCharacterId: string | null;
  onSelectCharacter: (characterId: string) => void;
  threadCountByCharacterId: Map<string, number>;
  lastUsedByCharacterId: Map<string, string | null>;
  fallbackClassId: string;
}) {
  const {
    selectedCharacterId,
    onSelectCharacter,
    threadCountByCharacterId,
    lastUsedByCharacterId,
    fallbackClassId
  } = props;
  const queryClient = useQueryClient();
  const portraitInputRef = useRef<HTMLInputElement>(null);
  const [editingCharacterId, setEditingCharacterId] = useState<string | null>(null);
  const [pendingPortraitFile, setPendingPortraitFile] = useState<File | null>(null);
  const [pendingPortraitPreview, setPendingPortraitPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<CharacterDraft>(() => toDraft(fallbackClassId));

  const charactersQuery = useQuery({
    queryKey: ["character-cards"],
    queryFn: getCharacterCards
  });
  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: getClasses
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["character-cards"] });
    await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: draft.name.trim(),
        libraryLabel: draft.libraryLabel.trim() || null,
        personality: draft.personality.trim(),
        description: draft.description.trim(),
        scenario: draft.scenario.trim(),
        backstory: draft.backstory.trim(),
        classId: (draft.classId.trim() || fallbackClassId).trim(),
        first_message: draft.first_message,
        example_messages: draft.example_messages
      };
      if (
        !payload.name ||
        !payload.personality ||
        !payload.description ||
        !payload.scenario ||
        !payload.backstory ||
        !payload.classId
      ) {
        throw new Error("Name, class, and core character fields are required.");
      }

      const runPortraitUpload = async (characterId: string) => {
        if (!pendingPortraitFile) return undefined;
        const uploaded = await uploadCharacterCardPortrait(characterId, pendingPortraitFile);
        return uploaded.portraitUrl;
      };

      if (editingCharacterId) {
        const portraitPath = await runPortraitUpload(editingCharacterId);
        await updateCharacterCard(editingCharacterId, {
          ...payload,
          ...(portraitPath !== undefined ? { portraitPath } : {})
        });
        return editingCharacterId;
      }

      const created = await createCharacterCard(payload);
      const portraitPath = await runPortraitUpload(created.id);
      if (portraitPath !== undefined) {
        await updateCharacterCard(created.id, {
          ...payload,
          portraitPath
        });
      }
      return created.id;
    },
    onSuccess: async (characterId) => {
      setError(null);
      setEditingCharacterId(characterId);
      setPendingPortraitFile(null);
      setPendingPortraitPreview(null);
      await refresh();
      const refreshed = await queryClient.fetchQuery({
        queryKey: ["character-cards"],
        queryFn: getCharacterCards
      });
      const updated = refreshed.find((entry) => entry.id === characterId);
      setDraft(
        toDraft(
          fallbackClassId,
          updated
            ? {
                name: updated.name,
                libraryLabel: updated.libraryLabel,
                personality: updated.personality,
                description: updated.description,
                scenario: updated.scenario,
                backstory: updated.backstory,
                classId: updated.classId,
                first_message: updated.first_message,
                example_messages: updated.example_messages
              }
            : null
        )
      );
      onSelectCharacter(characterId);
    },
    onError: (mutationError) => {
      setError(mutationError.message);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: deleteCharacterCard,
    onSuccess: async (_, deletedId) => {
      setError(null);
      await refresh();
      if (editingCharacterId === deletedId) {
        setEditingCharacterId(null);
        setDraft(toDraft(fallbackClassId));
      }
    },
    onError: (mutationError) => {
      setError(mutationError.message);
    }
  });

  const sortedCharacters = useMemo(() => {
    const all = [...(charactersQuery.data ?? [])];
    all.sort((a, b) => {
      const aLast = new Date(lastUsedByCharacterId.get(a.id) ?? a.updatedAt).getTime();
      const bLast = new Date(lastUsedByCharacterId.get(b.id) ?? b.updatedAt).getTime();
      return bLast - aLast;
    });
    return all;
  }, [charactersQuery.data, lastUsedByCharacterId]);

  return (
    <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
      <article className="rounded-xl border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="ell-kicker">Character Library</p>
          <button
            type="button"
            onClick={() => {
              setEditingCharacterId(null);
              setDraft(toDraft(fallbackClassId));
              setPendingPortraitFile(null);
              setPendingPortraitPreview(null);
              setError(null);
            }}
            className="ell-btn-secondary px-3 py-1.5 text-xs"
          >
            New Character
          </button>
        </div>

        <div className="space-y-2">
          {sortedCharacters.map((entry) => {
            const isSelected = selectedCharacterId === entry.id;
            return (
              <article
                key={entry.id}
                className={`rounded border p-3 ${
                  isSelected
                    ? "border-[var(--ell-gold)] bg-[color-mix(in_srgb,var(--ell-gold)_10%,var(--ell-surface))]"
                    : "border-[var(--ell-border)] bg-[var(--ell-surface)]"
                }`}
              >
                <div className="flex items-start gap-3">
                  <img
                    src={toPortraitUrl(entry.portraitPath, entry.name)}
                    alt={entry.name}
                    className="h-10 w-10 rounded-full border border-[var(--ell-border-accent)] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{entry.name}</p>
                    <p className="truncate text-xs text-[var(--ell-text-muted)]">
                      {entry.libraryLabel ?? "No library label"} | {classBadge(entry.classId)}
                    </p>
                    <p className="mt-1 text-xs text-[var(--ell-text-muted)]">
                      Threads: {threadCountByCharacterId.get(entry.id) ?? 0}
                    </p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectCharacter(entry.id)}
                    className="ell-btn-primary px-2 py-1 text-[10px]"
                  >
                    {isSelected ? "Current" : "Use"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setEditingCharacterId(entry.id);
                      setPendingPortraitFile(null);
                      setPendingPortraitPreview(null);
                      setDraft(
                        toDraft(fallbackClassId, {
                          name: entry.name,
                          libraryLabel: entry.libraryLabel,
                          personality: entry.personality,
                          description: entry.description,
                          scenario: entry.scenario,
                          backstory: entry.backstory,
                          classId: entry.classId,
                          first_message: entry.first_message,
                          example_messages: entry.example_messages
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
                      const confirmed = window.confirm(`Delete character ${entry.name}?`);
                      if (!confirmed) return;
                      deleteMutation.mutate(entry.id);
                    }}
                    className="rounded border border-[#6A3340] bg-[#2B1316] px-2 py-1 text-[10px] text-[#E2A8AD]"
                  >
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </article>

      <article className="rounded-xl border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] p-4">
        <p className="ell-kicker mb-2">{editingCharacterId ? "Edit Character" : "Create Character"}</p>
        <div className="mb-3 flex items-center gap-3">
          <img
            src={
              pendingPortraitPreview ??
              toPortraitUrl(
                charactersQuery.data?.find((entry) => entry.id === editingCharacterId)?.portraitPath ?? null,
                draft.name || "Character"
              )
            }
            alt="Character portrait preview"
            className="h-14 w-14 rounded-full border border-[var(--ell-border-accent)] object-cover"
          />
          <button
            type="button"
            onClick={() => portraitInputRef.current?.click()}
            className="ell-btn-secondary px-3 py-1.5 text-xs font-semibold"
          >
            Upload Portrait
          </button>
          <input
            ref={portraitInputRef}
            type="file"
            accept="image/jpeg,image/jpg,image/png,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const validationError = validatePortraitFile(file);
              if (validationError) {
                setError(validationError);
                event.target.value = "";
                return;
              }
              setError(null);
              setPendingPortraitFile(file);
              setPendingPortraitPreview(URL.createObjectURL(file));
              event.target.value = "";
            }}
          />
        </div>
        <div className="space-y-2">
          <input
            value={draft.name}
            onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
            placeholder="In-story name"
            className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-3 py-2 text-sm"
          />
          <input
            value={draft.libraryLabel}
            onChange={(event) => setDraft((prev) => ({ ...prev, libraryLabel: event.target.value }))}
            placeholder="Library label (e.g. Hoshi - Guild Rival)"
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
          <textarea
            value={draft.first_message}
            onChange={(event) => setDraft((prev) => ({ ...prev, first_message: event.target.value }))}
            rows={2}
            placeholder="First message"
            className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-3 py-2 text-sm"
          />
          <textarea
            value={draft.example_messages}
            onChange={(event) => setDraft((prev) => ({ ...prev, example_messages: event.target.value }))}
            rows={4}
            placeholder="Example messages"
            className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface)] px-3 py-2 text-sm"
          />
          {editingCharacterId ? (
            <p className="text-xs text-[var(--ell-text-muted)]">
              Last used:{" "}
              {lastUsedByCharacterId.get(editingCharacterId)
                ? new Date(lastUsedByCharacterId.get(editingCharacterId) ?? "").toLocaleDateString()
                : "Never"}
            </p>
          ) : null}
          {error ? <p className="text-xs text-[#E2A8AD]">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
              className="ell-btn-primary px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
            >
              {saveMutation.isPending
                ? "Saving..."
                : editingCharacterId
                  ? "Save Character"
                  : "Create Character"}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingCharacterId(null);
                setPendingPortraitFile(null);
                setPendingPortraitPreview(null);
                setDraft(toDraft(fallbackClassId));
                setError(null);
              }}
              className="ell-btn-secondary px-3 py-1.5 text-xs"
            >
              Reset
            </button>
            {editingCharacterId ? (
              <button
                type="button"
                onClick={() => onSelectCharacter(editingCharacterId)}
                className="ell-btn-secondary px-3 py-1.5 text-xs"
              >
                Use in New Thread
              </button>
            ) : null}
          </div>
        </div>
      </article>
    </section>
  );
}
