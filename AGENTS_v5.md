# AGENTS.md

## Mission
Build **Ellinia** as a **local-first, LAN-accessible, database-backed narrative RPG localhost webapp**.

This is **not**:
- a generic AI chat client
- a SillyTavern clone
- a universal worldbuilder
- a public SaaS product
- a fully procedural sandbox

It is a **curated RPG engine for one world: Ellinia**.

The app should combine:
- a persistent campaign database
- a structured game HUD / tracker
- contextual clickable actions
- freeform text fallback
- backend-resolved mechanics
- LLM narration constrained by backend truth
- editable persona/character cards for RP-style interaction

---

## Non-negotiable product truths

1. **Backend state is authoritative.**
   - The database is the source of truth for HP, AC, items, equipment, XP, skills, cooldowns, quests, relationship state, discoveries, and world state.
   - The model may describe outcomes. The backend decides what becomes real.

2. **The LLM is not the game engine.**
   - The LLM is for narration, atmosphere, NPC dialogue, descriptive interpretation, and bounded flavor.
   - Never let the LLM silently mutate canonical game state without backend validation.

3. **Mechanics are authored, not generated at runtime.**
   - Skills, recipes, items with mechanical effects, monster mechanics, classes, statuses, and core progression rules are authored in the database.
   - The app may unlock, reveal, or narrate authored content during play.
   - Do **not** implement runtime LLM creation of new skills, recipes, or mechanical systems.

4. **Ellinia is a hybrid UI, not pure freeform chat.**
   - Support contextual clickable actions for common interactions.
   - Keep a freeform input box for unusual player creativity.
   - Prefer structured actions where possible.

5. **Local-first means local app runtime and local data, not local inference.**
   - The backend runs on the user's laptop/desktop.
   - SQLite lives on the laptop/desktop.
   - Desktop browser and phone browser may connect over the local network.
   - The phone is a client only in V1.
   - V1 uses the **DeepSeek official API** with the exact model name **`deepseek-chat`** for both narration and extraction.

6. **Canon content is authored.**
   - Discoveries are authored-but-hidden until unlocked or revealed.
   - Do not design the app as a fully procedural sandbox.
   - Do not confuse "discovery" with "runtime invention."

7. **V1 must be aggressively scoped.**
   - Do not add multiplayer.
   - Do not add public deployment concerns.
   - Do not add universal user-authored world support.
   - Do not build a giant procedural economy.
   - Do not attempt fully autonomous balancing.
   - Do not build full party management UI.

---

## Locked implementation decisions for V1

These are not open for reinterpretation.

- Runtime shape: **localhost webapp with LAN browser access**
- Frontend: **React + TypeScript + Vite**
- Backend: **Node + TypeScript + Fastify**
- Database: **SQLite**
- ORM: **Drizzle**
- Validation: **Zod**
- Client state: **Zustand**
- Async/query layer: **TanStack Query**
- Styling: **Tailwind CSS**
- Model provider: **DeepSeek official API only**
- Narration model: **`deepseek-chat`**
- Extraction model: **`deepseek-chat`** with a separate extraction prompt path
- Prompt paths: **separate narration prompt and extraction prompt**
- Mechanics: **authored only**
- Combat: **backend-resolved with formulas + seeded RNG**
- Combat flow: **round-based**
- Initiative: **fixed once per combat**
- Structured actions: **hard player intent**
- Companions: **editable card-based characters with limited V1 scope, max 1–2 active companions**
- Tracker compatibility: **conceptual inspiration only; no direct old-save compatibility required**
- Canon seeding: **curated manual vertical slice first**

---

## Product intent
The app should feel like a **private Summoned One HUD** layered over a living story.

The player sees:
- story feed
- current scene context
- stats / HP / AC / conditions
- inventory and equipment
- authored skills such as Great Sage and Thread Sight
- companion cards when present
- contextual actions based on scene state

The player can:
- click structured actions for reliable interactions
- type freeform actions when they want creativity
- create/edit persona and companion character-card-style metadata
- continue a persistent campaign over many sessions

---

## Required architectural stance

Use a **split-responsibility** design.

### Backend / rules layer owns
- campaigns and saves
- entities and canonical content
- validation
- stat/resource updates
- inventory counts
- equipment legality
- XP thresholds
- quest progression
- legality checks
- cooldowns
- skill gating and unlock checks
- crafting input/output legality
- combat resolution logic
- companion state
- encounter state
- RNG and reproducible turn outcomes

### Story model owns
- narration
- atmosphere
- NPC dialogue
- skill flavor text
- item flavor text
- discovery presentation for already-authored content
- contextual presentation of already-resolved outcomes
- companion intended actions based on companion card personality/backstory/scenario

### Extraction layer owns
- converting fuzzy freeform turns into candidate structured actions
- reading hidden engine annotations when present
- suggesting candidate player intent for backend validation

Important:
- Extraction outputs candidates, not truth.
- Narration does not determine mechanics.
- The backend resolves mechanics before narration.
- Companion intended actions may be proposed by the LLM, but the backend must validate legality and resolve the result.

---

## Input model

Implement three input paths.

1. **Quick actions**
   - one-click common actions: attack, guard, run, hide, drink potion, use Thread Sight, ask Great Sage, rest, travel, call for help

2. **Entity action menus**
   - click an item, skill, NPC, enemy, companion, or location to open context-aware actions
   - examples:
     - Bronze Dagger -> Attack / Throw / Inspect / Equip / Use with Thread Sight
     - Healing Potion -> Drink / Inspect / Give
     - Companion Card -> Talk / Check Status / Ask for Help / Give Item
     - Enemy -> Attack / Inspect / Target / Observe
     - Location -> Travel / Inspect / Enter / Rest

3. **Freeform text**
   - for unusual or creative actions
   - do **not** send every freeform input through model extraction automatically
   - use the following routing rule:

### Freeform routing rule (locked)

Apply these checks in order:

1. If the input came from a button click or entity menu → **bypass extraction entirely, handle directly**
2. If the typed input exactly matches a known command word (attack, run, hide, rest, guard, travel, craft, equip, inspect, give, talk) → **handle directly via backend heuristics**
3. If the typed input is longer than a single command word or does not match any known command → **send to extraction model**

Structured actions are **hard intent**, not soft hints.
If a structured action cannot be performed, the backend must reject it with a reason and the narration model must present that reason as an in-world moment.

---

## Turn pipeline

A normal turn must follow this exact pipeline. Each step receives a typed payload from the previous step.

### Step 1 — Read campaign state
Read from SQLite:
- player state
- scene state
- relevant quests
- recent history (last 5 turns)
- relevant canon entries
- companion state if present

### Step 2 — Capture player intent → `PlayerIntent`

```
PlayerIntent {
  source: "button" | "command-word" | "freeform-ai"
  actionType: "attack" | "run" | "hide" | "use-item" | "equip" | "craft" |
              "talk" | "inspect" | "give" | "rest" | "travel" | "call-for-help"
  targetId: string | null        // who or what they are acting on
  itemId: string | null          // item involved if any
  rawText: string | null         // original typed text if freeform
}
```

### Step 3 — Resolve intent into candidate actions
- Structured actions (button / command-word) go directly to Step 4
- Freeform actions go through extraction prompt first, then Step 4

### Step 4 — Backend resolves mechanics → `ResolvedResult`

```
ResolvedResult {
  success: boolean
  rejectionReason: string | null    // plain text reason if success is false
  changes: [                        // list of state changes that occurred
    { type: "hp" | "item" | "quest" | "status" | "xp" | "cooldown", ... }
  ]
  rollDetails: {                    // present only when a dice roll occurred
    roll: number
    modifier: number
    total: number
    dc: number | null
    outcome: "hit" | "miss" | "success" | "failure"
  } | null
}
```

### Step 5 — Assemble narration prompt → `NarrationRequest`

```
NarrationRequest {
  resolvedResult: ResolvedResult
  sceneContext: {
    locationId: string
    activeEnemies: Enemy[]
    companionsPresent: CompanionCard[]
  }
  recentHistory: string[]           // last 3–5 turns of story prose
  playerCard: {
    name: string
    class: string
    personality: string
  }
  companionCards: CompanionCard[]
}
```

### Step 6 — Generate narration
Send `NarrationRequest` to DeepSeek narration prompt.
Receive story prose.
If `success` is false, the model narrates `rejectionReason` as an in-world moment.
The model does not mention dice, numbers, or mechanical terms directly.

### Step 7 — Persist updated state
Write all changes from `ResolvedResult` to SQLite.
Write turn log entry.

---

## Prompt scaffolds (locked)

### Narration prompt

```
[SYSTEM]
You are the narrator of Ellinia, a dark fantasy isekai RPG.
Write in the style of C.S. Pacat — controlled, restrained,
subtext-heavy. Power dynamics through physical detail.
Do not invent new mechanics. Narrate only what the backend
has already resolved.

[CONTEXT]
Scene: {sceneContext}
Player: {playerCard}
Companions present: {companionCards}
Recent history: {recentHistory}

[RESOLVED RESULT]
{resolvedResult}

[INSTRUCTION]
Write 2–4 paragraphs narrating what just happened.
If success was false, narrate the rejection reason
as an in-world moment. Do not mention dice, numbers,
or game mechanics directly.
```

### Extraction prompt

```
[SYSTEM]
You are a game action parser for Ellinia RPG.
Your job is to read what the player typed and return
a structured action in JSON only.
Return nothing except valid JSON. No explanation,
no preamble, no markdown.

[KNOWN ACTION TYPES]
attack, run, hide, use-item, equip, craft, talk,
inspect, give, rest, travel, call-for-help

[PLAYER INPUT]
{rawText}

[AVAILABLE TARGETS]
{listOfNearbyEntities}

[AVAILABLE ITEMS]
{playerInventory}

[EXPECTED OUTPUT FORMAT]
{
  "actionType": "attack",
  "targetId": "ribbon-pig-1",
  "itemId": "bronze-dagger-1",
  "confidence": "high" | "medium" | "low"
}
If you cannot confidently parse an action, return:
{
  "actionType": "unknown",
  "confidence": "low"
}
```

If confidence comes back `low`, the backend must ask the player to clarify rather than proceeding.

---

## Rejection contract (locked)

When the backend rejects a player action:

1. Backend returns `ResolvedResult` with `success: false` and a plain-text `rejectionReason`
2. The `rejectionReason` is passed into the narration prompt
3. The narration model presents the rejection as an in-world moment
4. No cold error messages are shown to the player

Examples of in-world rejections:
- Skill on cooldown → *"Your body refuses to move, the skill still exhausted from last round"*
- Support class trying to attack → *"Something holds you back — not courage, but the deep-worn knowledge of what you are"*
- Item not in inventory → *"Your hand reaches and finds nothing"*

---

## D&D-lite rules contract

- Core stats: **Strength, Dexterity, Constitution, Intelligence, Wisdom, Charisma**
- Skill list: **use all 18 standard D&D skills**
- Roll types: **attack rolls** and **ability checks** only
- Attack roll: **d20 + stat mod + proficiency bonus + class bonus** vs target AC
- Ability check: **d20 + relevant stat mod + proficiency/backstory/class bonuses** vs DC
- Initiative: **fixed once per combat**
- Crits: **natural 20 on an attack roll = x2 damage**
- Damage: **weapon/skill base damage + relevant stat modifier**
- Damage is not a separate damage-dice roll in V1
- Death: **immediate death, no downed/KO state in V1**
- Status effects: **yes/no statuses lasting authored numbers of rounds; no saving throws in V1**

### Attack stat mapping
- Fighter / Paladin melee: **STR**
- Rogue / Ranger finesse/ranged: **DEX**
- Wizard / Alchemist offensive abilities: **INT**
- Cleric: **WIS**
- Support classes are non-combat; do not receive attack actions in normal play

### AC baselines by class (locked)

| Class | Base AC |
|---|---|
| Fighter | 16 |
| Paladin | 16 |
| Cleric | 14 |
| Rogue | 13 |
| Ranger | 13 |
| Wizard | 11 |
| Alchemist | 11 |
| Merchant | 10 |
| Blacksmith | 10 |
| Cook / Gatherer / Tailor / Farmer | 10 |

AC is further modified by equipped gear and active buffs / potion effects.

### Proficiency bonus by level (locked)

| Levels | Bonus |
|---|---|
| 1–4 | +2 |
| 5–8 | +3 |
| 9–12 | +4 |
| 13–16 | +5 |
| 17–20 | +6 |

### Class attack bonus (locked)

| Class | Attack Bonus |
|---|---|
| Fighter / Paladin | +3 |
| Rogue / Ranger | +2 |
| Wizard / Alchemist | +2 |
| Cleric | +1 |
| Support classes | none (non-combat) |

### Support-class combat restriction
Support classes do not fight in the world.
When forced into danger, backend-allowed actions are restricted to:
- run
- hide
- call for help

Do not expose normal attack actions for support-class characters unless a future authored exception is added explicitly.

---

## Companion policy for V1

Companions are allowed in V1, but only in a **constrained card-based form**.

Allowed:
- create/edit character-card-style fields: personality, description, scenario, backstory, class
- class-based skills, HP, AC, gear, death state
- dialogue presence
- relationship state
- targetable healing/support interactions
- max **1–2 active companions** in a scene
- direct player interaction via companion cards and chat-like interaction
- auto-action in combat

Not allowed in V1:
- raw manual editing of stats or direct stat cheating UI
- deep party tactics UI
- fully autonomous companion build systems
- broad party AI trees
- full JRPG party management

Companion combat rule:
- the LLM may propose companion intent based on the companion card
- the backend validates legality and resolves mechanics
- the LLM narrates the resolved result

---

## State extraction policy

Use the cheapest reliable mechanism.

### Prefer deterministic handling when possible
Examples:
- button clicks
- explicit inventory actions
- equip / unequip
- quest accept / turn-in
- consuming known items
- choosing a known skill
- crafting from a known recipe
- companion-targeted actions from menus

### Use extraction only when needed
Examples:
- fuzzy combat intent
- mixed actions in one sentence
- unusual environmental interactions
- social intent not represented by structured UI

### Prefer machine-readable annotations over raw prose parsing
- If the narration call can emit a hidden engine block, use it.
- Engine blocks are candidate reports until backend validation succeeds.

---

## Persona / character card policy

V1 supports:
- editable **Persona** (the user/player identity in RP terms)
- editable **Character** cards (companions / RP characters)

Editable fields in V1:
- personality
- description
- scenario
- backstory
- class

Not directly editable in V1:
- raw derived stats
- raw skill list outside authored class progression
- arbitrary mechanical flags

Backstory effects:
- grants **2 skill proficiencies**
- grants **+1 to one specific skill chosen during setup**
- do not implement contextual tags in V1

---

## V1 class scope

Playable / seed-focus classes for V1:
- Fighter
- Rogue
- Wizard
- Cleric
- Merchant
- Blacksmith
- Alchemist

World class families may include more later, but do not overbuild beyond the V1 set unless needed.

Support classes are socially oppressed in-world and mechanically non-combat in normal play. Preserve that world rule.

---

## Initial content slice

Use a curated first slice centered on:
- **Earth into Fantasy / Ellinia-style isekai entry**
- **Henesys Town**
- **The Adventurer's Guild**

Initial enemies:
- Orange Mushroom
- Pig
- Ribbon Pig
- Green Slime

Initial quests:
- Kill 10 Ribbon Pigs
- Delivery item to NPC
- Escort merchant to Henesys Outskirts

Initial companions:
- **Sunggyu** — Rogue, rival, tends to get in the way of the user
- **Blacksmith Mentor** — Blacksmith, cheery, bright, friendly mentor to the user

Do not try to flesh out the whole world before the core loop works.

---

## Engineering style

Prefer:
- boring, maintainable tools
- explicit schemas
- typed payloads
- clear ownership boundaries
- inspectable formulas
- deterministic validation
- small vertical slices

Avoid:
- premature abstraction for multiple worlds
- vague "AI will figure it out" logic
- over-normalizing before gameplay exists
- giant migrations for speculative systems
- tightly coupling prompts to UI components

---

## What success looks like

A good V1 lets the user:
- create/load a campaign locally
- open the app from laptop browser and phone browser on the same local network
- play through a small Henesys-centered narrative loop
- interact with editable persona/companion cards
- fight authored monsters with backend-resolved D&D-lite combat
- use authored skills and items
- complete quests
- persist state across sessions
- feel like the world is responsive without the mechanics becoming fuzzy

---

## If a design choice is ambiguous

Bias toward:
1. backend authority
2. authored mechanics
3. smaller scope
4. structured UI over pure prose parsing
5. local-first simplicity

When in doubt, do the simpler thing that preserves system integrity.
