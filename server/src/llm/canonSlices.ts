export type CanonSlice = {
  id: string;
  title: string;
  content: string;
  tags: string[];
};

type CanonSelectionArgs = {
  locationId: string;
  playerClassId: string;
  playerClassIsSupport: boolean;
  activeCharacterClassId?: string | null;
  includeSageHooks?: boolean;
};

const CANON_SLICES: CanonSlice[] = [
  {
    id: "ellinia-core-tone",
    title: "Ellinia Tone",
    content:
      "Ellinia is an oppressive fantasy world where power hierarchies are felt in small daily interactions before open violence.",
    tags: ["global", "tone"]
  },
  {
    id: "summoned-one-hud",
    title: "Summoned One HUD",
    content:
      "The Summoned One perceives a private HUD layer: tactical clarity and system feedback coexist with social danger.",
    tags: ["global", "hud", "summoned-one"]
  },
  {
    id: "henesys-town-social",
    title: "Henesys Town",
    content:
      "Henesys Town is safe but politically watchful; guild reputation, class bias, and social debt shape outcomes.",
    tags: ["location:henesys-town", "location:adventurers-guild"]
  },
  {
    id: "henesys-outskirts-risk",
    title: "Henesys Outskirts",
    content:
      "The outskirts are unstable ground where monsters, escorts, and ambushes blur the line between routine work and lethal risk.",
    tags: ["location:henesys-outskirts"]
  },
  {
    id: "support-class-oppression",
    title: "Support-Class Oppression",
    content:
      "Support classes are pressured into service roles; social contempt and dependency coexist, creating unequal expectations.",
    tags: ["support-class", "class:merchant", "class:blacksmith"]
  },
  {
    id: "combat-classes",
    title: "Combat Class Culture",
    content:
      "Fighters, rogues, and casters are judged by visible performance; failure in public quickly becomes a social marker.",
    tags: ["class:fighter", "class:rogue", "class:wizard", "class:cleric", "class:alchemist"]
  },
  {
    id: "great-sage-hook",
    title: "Great Sage Hook",
    content:
      "Great Sage is a bounded advisor voice that interprets known facts; it does not rewrite reality or invent mechanics.",
    tags: ["great-sage", "system-hook"]
  },
  {
    id: "thread-sight-hook",
    title: "Thread Sight Hook",
    content:
      "Thread Sight reveals authored patterns on valid targets only; unavailable targets should fail clearly and safely.",
    tags: ["thread-sight", "system-hook"]
  }
];

function hasTag(slice: CanonSlice, tag: string): boolean {
  return slice.tags.includes(tag);
}

export function selectCanonSlices(args: CanonSelectionArgs): CanonSlice[] {
  const selected: CanonSlice[] = [];

  const add = (sliceId: string) => {
    const found = CANON_SLICES.find((entry) => entry.id === sliceId);
    if (!found) return;
    if (!selected.some((entry) => entry.id === found.id)) selected.push(found);
  };

  add("ellinia-core-tone");
  add("summoned-one-hud");

  const locationMatch = CANON_SLICES.find((slice) => hasTag(slice, `location:${args.locationId}`));
  if (locationMatch) add(locationMatch.id);

  const playerClassMatch = CANON_SLICES.find((slice) => hasTag(slice, `class:${args.playerClassId}`));
  if (playerClassMatch) add(playerClassMatch.id);

  if (args.activeCharacterClassId) {
    const activeClassMatch = CANON_SLICES.find((slice) =>
      hasTag(slice, `class:${args.activeCharacterClassId!}`)
    );
    if (activeClassMatch) add(activeClassMatch.id);
  }

  if (args.playerClassIsSupport) {
    add("support-class-oppression");
  }

  if (args.includeSageHooks) {
    add("great-sage-hook");
    add("thread-sight-hook");
  }

  return selected.slice(0, 4);
}
