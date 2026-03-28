export type CampaignPhase = "exploration" | "combat" | "town" | "dialogue" | "rest";

export type AvailableActionId =
  | "attack"
  | "guard"
  | "run"
  | "hide"
  | "use-item"
  | "use-skill"
  | "talk"
  | "travel"
  | "craft"
  | "rest"
  | "inspect";

export type AvailableAction = {
  id: AvailableActionId;
  label: string;
};

type DerivePhaseArgs = {
  inCombat: boolean;
  locationIsSafe: boolean;
  routeResolvedMode?: "conversation" | "mechanical" | "hybrid" | null;
  actionType?: string | null;
  restSucceeded?: boolean;
};

type BuildActionsArgs = {
  phase: CampaignPhase;
  inCombat: boolean;
  locationIsSafe: boolean;
  restEligible: boolean;
  craftingStations: string[];
  hasHumanoidCombatTarget: boolean;
  companionNameInScene: string | null;
};

const DEFAULT_ACTION_LABELS: Record<AvailableActionId, string> = {
  attack: "Attack",
  guard: "Guard",
  run: "Run",
  hide: "Hide",
  "use-item": "Use Item",
  "use-skill": "Use Skill",
  talk: "Talk",
  travel: "Travel",
  craft: "Craft",
  rest: "Rest",
  inspect: "Inspect"
};

export function derivePhase(args: DerivePhaseArgs): CampaignPhase {
  if (args.inCombat) return "combat";
  if (args.restSucceeded) return "rest";
  if (args.routeResolvedMode === "conversation" || args.actionType === "talk") {
    return "dialogue";
  }
  return args.locationIsSafe ? "town" : "exploration";
}

function talkLabel(args: {
  phase: CampaignPhase;
  inCombat: boolean;
  locationIsSafe: boolean;
  companionNameInScene: string | null;
}) {
  if (args.inCombat || args.phase === "combat") return "Negotiate";
  if (args.companionNameInScene) return `Talk to ${args.companionNameInScene}`;
  if (args.phase === "town" || (args.phase === "dialogue" && args.locationIsSafe)) return "Speak";
  return "Talk";
}

function dedupeActionIds(ids: AvailableActionId[]): AvailableActionId[] {
  const seen = new Set<AvailableActionId>();
  const deduped: AvailableActionId[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    deduped.push(id);
  }
  return deduped;
}

function baseActionIds(args: {
  phase: CampaignPhase;
  locationIsSafe: boolean;
  hasHumanoidCombatTarget: boolean;
}): AvailableActionId[] {
  if (args.phase === "combat") {
    return [
      "attack",
      "guard",
      "run",
      "hide",
      "use-item",
      "use-skill",
      ...(args.hasHumanoidCombatTarget ? (["talk"] as const) : [])
    ];
  }

  if (args.phase === "town") {
    return ["talk", "travel", "use-item", "inspect"];
  }

  if (args.phase === "rest") {
    return ["rest", "talk", "travel", "use-item", "inspect"];
  }

  if (args.phase === "dialogue") {
    return args.locationIsSafe
      ? ["talk", "travel", "use-item", "inspect"]
      : ["talk", "travel", "attack", "use-item", "inspect", "hide"];
  }

  return ["travel", "attack", "use-item", "inspect", "hide"];
}

export function buildAvailableActions(args: BuildActionsArgs): AvailableAction[] {
  const ids = baseActionIds({
    phase: args.phase,
    locationIsSafe: args.locationIsSafe,
    hasHumanoidCombatTarget: args.hasHumanoidCombatTarget
  });
  if (args.restEligible) ids.push("rest");
  if (args.craftingStations.length > 0) ids.push("craft");

  const talkActionLabel = talkLabel({
    phase: args.phase,
    inCombat: args.inCombat,
    locationIsSafe: args.locationIsSafe,
    companionNameInScene: args.companionNameInScene
  });

  return dedupeActionIds(ids).map((id) => ({
    id,
    label: id === "talk" ? talkActionLabel : DEFAULT_ACTION_LABELS[id]
  }));
}

export function serializeAvailableActions(actions: AvailableAction[]): string {
  return JSON.stringify(actions);
}

export function parseAvailableActionsJson(value: string | null | undefined): AvailableAction[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => entry as Partial<AvailableAction>)
      .filter(
        (entry) =>
          typeof entry.id === "string" &&
          typeof entry.label === "string" &&
          entry.id.trim().length > 0 &&
          entry.label.trim().length > 0
      )
      .map((entry) => ({
        id: entry.id as AvailableActionId,
        label: entry.label as string
      }));
  } catch {
    return [];
  }
}

type CombatantSnapshot = {
  templateId?: string;
  name?: string;
  entityType?: string;
};

export function hasHumanoidCombatTarget(activeEnemiesJson: string): boolean {
  try {
    const parsed = JSON.parse(activeEnemiesJson) as unknown;
    if (!Array.isArray(parsed)) return false;
    if (parsed.length === 0) return true;

    return parsed.some((entry) => {
      const combatant = entry as CombatantSnapshot;
      if (combatant.entityType === "npc" || combatant.entityType === "companion") return true;
      if (typeof combatant.templateId === "string" && combatant.templateId.startsWith("npc:")) {
        return true;
      }

      const lowerName = String(combatant.name ?? "").toLowerCase();
      return (
        lowerName.includes("guard") ||
        lowerName.includes("receptionist") ||
        lowerName.includes("bandit") ||
        lowerName.includes("villager")
      );
    });
  } catch {
    return false;
  }
}
