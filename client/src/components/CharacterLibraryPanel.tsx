import { useMemo, useState } from "react";
import { toPortraitUrl } from "./portraitUtils";

export type CharacterLibraryEntry = {
  id: string;
  name: string;
  libraryLabel: string | null;
  classId: string;
  portraitPath: string | null;
  description: string;
  threadCount: number;
  lastUsedAt: string | null;
  latestThreadName: string | null;
};

function formatDate(value: string | null) {
  if (!value) return "Never";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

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

function classRole(classId: string) {
  const map: Record<string, string> = {
    fighter: "Fighter",
    wizard: "Mage",
    rogue: "Rogue",
    blacksmith: "Smith",
    cleric: "Cleric",
    alchemist: "Alchemist",
    merchant: "Merchant"
  };
  return map[classId] ?? classId;
}

export function CharacterLibraryPanel(props: {
  entries: CharacterLibraryEntry[];
  selectedCharacterId: string | null;
  onSelectCharacter: (characterId: string) => void;
}) {
  const { entries, selectedCharacterId, onSelectCharacter } = props;
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "name" | "threads">("recent");

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const next = entries.filter((entry) => {
      if (!term) return true;
      return (
        entry.name.toLowerCase().includes(term) ||
        (entry.libraryLabel ?? "").toLowerCase().includes(term) ||
        entry.classId.toLowerCase().includes(term)
      );
    });

    next.sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "threads") return b.threadCount - a.threadCount;
      return new Date(b.lastUsedAt ?? 0).getTime() - new Date(a.lastUsedAt ?? 0).getTime();
    });
    return next;
  }, [entries, search, sortBy]);

  return (
    <section className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name, label, or class"
          className="w-full rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-3 py-2 text-sm"
        />
        <select
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value as "recent" | "name" | "threads")}
          className="rounded border border-[var(--ell-border)] bg-[var(--ell-surface-soft)] px-3 py-2 text-sm"
        >
          <option value="recent">Sort: Recently used</option>
          <option value="name">Sort: Name</option>
          <option value="threads">Sort: Thread count</option>
        </select>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {filtered.map((entry) => {
          const selected = selectedCharacterId === entry.id;
          return (
            <article
              key={entry.id}
              className={`rounded-2xl border p-4 ${
                selected
                  ? "border-[var(--ell-gold)] bg-[color-mix(in_srgb,var(--ell-gold)_12%,var(--ell-surface-soft))]"
                  : "border-[var(--ell-border)] bg-[var(--ell-surface-soft)]"
              }`}
            >
              <div className="flex items-start gap-3">
                <img
                  src={toPortraitUrl(entry.portraitPath, entry.name)}
                  alt={entry.name}
                  className="h-12 w-12 rounded-full border border-[var(--ell-border-accent)] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{entry.name}</p>
                  <p className="truncate text-xs text-[var(--ell-text-muted)]">
                    {entry.libraryLabel ?? "No library label"}
                  </p>
                  <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-[var(--ell-gold)]">
                    {classBadge(entry.classId)}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--ell-text-muted)]">
                    Role: {classRole(entry.classId)}
                  </p>
                </div>
              </div>
              <p className="mt-3 line-clamp-2 text-xs text-[var(--ell-text-soft)]">
                {entry.description || "No character description yet."}
              </p>
              <p className="mt-3 text-[11px] text-[var(--ell-text-muted)]">
                Threads: {entry.threadCount} | Last used: {formatDate(entry.lastUsedAt)}
              </p>
              <p className="mt-1 truncate text-[11px] text-[var(--ell-text-muted)]">
                Latest route: {entry.latestThreadName ?? "None yet"}
              </p>
              <button
                type="button"
                onClick={() => onSelectCharacter(entry.id)}
                className="ell-btn-primary mt-3 w-full px-3 py-1.5 text-xs font-semibold"
              >
                {selected ? "Current Character" : "Select Character"}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
