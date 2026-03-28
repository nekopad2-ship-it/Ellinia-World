import type { CanonSlice } from "./canonSlices.js";
import { selectCanonSlices } from "./canonSlices.js";

type CompanionMemoryFact = {
  name: string;
  relationshipValue: number;
  isActive: boolean;
};

type MemoryContextArgs = {
  locationId: string;
  locationName: string;
  playerName: string;
  playerClassId: string;
  playerClassName: string;
  playerClassIsSupport: boolean;
  activeCharacterName?: string | null;
  activeCharacterClassId?: string | null;
  companions: CompanionMemoryFact[];
  rollingSummary: string | null;
  includeSageHooks?: boolean;
};

export type MemoryContextOutput = {
  essentials: string[];
  triggeredLore: string[];
  rollingSummary: string | null;
  canonSlices: CanonSlice[];
  trace: {
    essentialsCount: number;
    triggeredLoreIds: string[];
    canonSliceIds: string[];
  };
};

const LOCATION_TRIGGERED_LORE: Record<string, { id: string; text: string }> = {
  "henesys-town": {
    id: "lore-location-henesys-town",
    text: "Henesys Town rewards restraint and social calibration; direct aggression carries political consequences."
  },
  "adventurers-guild": {
    id: "lore-location-guild",
    text: "The Adventurer's Guild tracks reliability over bravado; records and witness impressions matter."
  },
  "henesys-outskirts": {
    id: "lore-location-outskirts",
    text: "In the outskirts, caution and formation discipline keep small encounters from spiraling."
  }
};

const CLASS_TRIGGERED_LORE: Record<string, { id: string; text: string }> = {
  fighter: {
    id: "lore-class-fighter",
    text: "Fighters are expected to hold the line visibly; hesitation is read as weakness."
  },
  rogue: {
    id: "lore-class-rogue",
    text: "Rogues are judged by precision and timing rather than declarations."
  },
  wizard: {
    id: "lore-class-wizard",
    text: "Wizards are respected for results but distrusted when intent is unclear."
  },
  cleric: {
    id: "lore-class-cleric",
    text: "Clerics are pulled between duty, mercy, and faction expectation."
  },
  merchant: {
    id: "lore-class-merchant",
    text: "Merchants are expected to optimize risk and debt, not display heroic force."
  },
  blacksmith: {
    id: "lore-class-blacksmith",
    text: "Blacksmiths are valued for reliability and output, often overlooked as strategists."
  },
  alchemist: {
    id: "lore-class-alchemist",
    text: "Alchemists are expected to solve problems with preparation, not improvisational bravado."
  }
};

function buildEssentials(args: MemoryContextArgs): string[] {
  const essentials: string[] = [
    `Player persona: ${args.playerName} (${args.playerClassName}).`,
    `Current location: ${args.locationName} (${args.locationId}).`
  ];

  if (args.activeCharacterName) {
    essentials.push(`Active roleplay character: ${args.activeCharacterName}.`);
  } else {
    essentials.push("No active roleplay character is selected; narrator fallback remains valid.");
  }

  const notableCompanions = args.companions
    .filter((companion) => companion.relationshipValue >= 3)
    .sort((a, b) => b.relationshipValue - a.relationshipValue)
    .slice(0, 2);

  for (const companion of notableCompanions) {
    essentials.push(
      `${companion.name} relationship marker: ${companion.relationshipValue} (${companion.isActive ? "present" : "off-scene"}).`
    );
  }

  return essentials;
}

function buildTriggeredLore(args: MemoryContextArgs): { lore: string[]; loreIds: string[] } {
  const lore: string[] = [];
  const loreIds: string[] = [];

  const locationLore = LOCATION_TRIGGERED_LORE[args.locationId];
  if (locationLore) {
    lore.push(locationLore.text);
    loreIds.push(locationLore.id);
  }

  const classLore = CLASS_TRIGGERED_LORE[args.playerClassId];
  if (classLore) {
    lore.push(classLore.text);
    loreIds.push(classLore.id);
  }

  lore.push("Summoned One HUD context is private to the player and should be referenced with restraint.");
  loreIds.push("lore-summoned-one-hud");

  if (args.playerClassIsSupport) {
    lore.push("Support-class social pressure should be present as background tension without caricature.");
    loreIds.push("lore-support-class-pressure");
  }

  return {
    lore: lore.slice(0, 4),
    loreIds: loreIds.slice(0, 4)
  };
}

export function buildMemoryContext(args: MemoryContextArgs): MemoryContextOutput {
  const essentials = buildEssentials(args);
  const triggered = buildTriggeredLore(args);
  const canonSlices = selectCanonSlices({
    locationId: args.locationId,
    playerClassId: args.playerClassId,
    playerClassIsSupport: args.playerClassIsSupport,
    activeCharacterClassId: args.activeCharacterClassId,
    includeSageHooks: args.includeSageHooks
  });

  return {
    essentials,
    triggeredLore: triggered.lore,
    rollingSummary: args.rollingSummary,
    canonSlices,
    trace: {
      essentialsCount: essentials.length,
      triggeredLoreIds: triggered.loreIds,
      canonSliceIds: canonSlices.map((slice) => slice.id)
    }
  };
}

export function rollSummaryText(args: {
  existingSummary: string | null;
  turnNumber: number;
  playerInput: string;
  responseContent: string;
  maxLength?: number;
}): string {
  const maxLength = args.maxLength ?? 1600;
  const compactEntry = `T${args.turnNumber} | U: ${args.playerInput.replace(/\s+/g, " ")} | R: ${args.responseContent.replace(/\s+/g, " ")}`;

  const next = args.existingSummary
    ? `${args.existingSummary}\n${compactEntry}`
    : compactEntry;

  if (next.length <= maxLength) return next;
  return next.slice(next.length - maxLength);
}
