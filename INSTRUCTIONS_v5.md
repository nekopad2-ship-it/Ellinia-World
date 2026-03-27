# INSTRUCTIONS.md

## Project name
Ellinia

## What this project is
Ellinia is a **local-first, LAN-accessible, browser-based narrative RPG** built around a fixed world, a persistent campaign database, a story model, and a structured game HUD.

The backend runs on the user's laptop/desktop and stores a local SQLite database. The desktop browser and phone browser can access the app over the local network. In V1, the phone is only a client.

It is inspired by:
- RP chat systems like SillyTavern / Character.AI character cards
- AI-assisted text adventures
- D&D-style stats and d20 resolution
- isekai RPG framing similar to Ellinia / Vantiel-style persistent-world play

It is **not** intended to be:
- a generic AI roleplay shell
- a system where the LLM invents the game at runtime
- a public SaaS platform in V1
- a full CRPG with deep tactical party management

## Core product statement
Ellinia should feel like:

> a private Summoned One HUD layered over a persistent AI-narrated RPG campaign with editable character cards and backend-owned mechanics

The user is not just chatting. The user is playing inside a campaign state.

---

## Product stance

### Constraint over flexibility
Ellinia is not trying to be as flexible as generic AI story products.
That is intentional.

The tradeoff:
- less universal
- more curated
- more systemic
- more consistent
- more game-like

The world, classes, items, monsters, recipes, and mechanics are authored and structured.
Freeform creativity exists, but inside a stronger rules frame.

### Authored mechanics are a feature, not a compromise
For V1:
- skills are authored
- recipes are authored
- combat formulas are authored
- statuses are authored
- monster abilities are authored

The LLM helps the game feel alive.
It does not invent new hard mechanics.

---

## Locked decisions for V1

These are not open for reinterpretation.

### Runtime and scope
- Runtime shape: **localhost webapp with LAN browser access**
- Scope: **single-player only**
- Storage: **local SQLite database**
- Deployment target: **local use, not public deployment**
- Phone access: **browser client over local network; backend remains on laptop/desktop**

### Stack
- Frontend: **React + TypeScript + Vite**
- Backend: **Node + TypeScript + Fastify**
- Database: **SQLite**
- ORM: **Drizzle**
- Validation: **Zod**
- Client state: **Zustand**
- Query/data fetching: **TanStack Query**
- Styling: **Tailwind CSS**

### Model integration
- Model provider: **DeepSeek official API only**
- Exact API model for narration: **`deepseek-chat`**
- Exact API model for extraction: **`deepseek-chat`**
- Prompt paths: **separate narration prompt and extraction prompt**
- Prompt assembly: **centralized on the backend**
- Do not assume a multi-provider UI in V1

### Mechanics
- Skills, recipes, items with mechanical effects, statuses, monster abilities, and progression rules are **authored only**
- Skill unlocks: backend unlocks authored `skill_templates`; the LLM narrates the unlock
- Recipe discovery: backend reveals authored `recipe_templates`; the LLM narrates the discovery
- Structured actions: **hard player intent, not loose suggestions**
- Combat: **backend-resolved with formulas + seeded RNG; the LLM narrates the result**
- Combat flow: **round-based**
- Initiative: **fixed once per combat**
- Crits: **natural 20 = x2 damage**
- Death: **immediate; no downed/KO state in V1**
- Status effects: **binary effects lasting authored round counts; no saving throws in V1**

### D&D-lite rules contract
- Core stats: **Strength, Dexterity, Constitution, Intelligence, Wisdom, Charisma**
- Skills: **all 18 standard D&D skills**
- Roll types: **attack rolls** and **ability checks** only
- Attack formula: **d20 + stat mod + proficiency bonus + class bonus** vs AC
- Ability check formula: **d20 + relevant stat mod + proficiency/backstory/class bonuses** vs DC
- Damage formula: **weapon/skill base damage + relevant stat modifier**
- No separate damage dice roll in V1

### Attack stat mapping
- Fighter / Paladin melee: **STR**
- Rogue / Ranger finesse/ranged: **DEX**
- Wizard / Alchemist offensive abilities: **INT**
- Cleric: **WIS**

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

### Companions
- Companions are **in scope for V1**
- They exist as **editable character cards**
- V1 supports **max 1–2 active companions**
- V1 does **not** include full party management or deep party AI
- Companions have class, skills, HP, AC, gear, and death state
- Companions auto-act in combat
- The LLM proposes companion intent based on the card; backend validates and resolves mechanics

### Persona / character card editing
Editable in V1:
- personality
- description
- scenario
- backstory
- class

Not directly editable in V1:
- raw derived stats
- arbitrary skill lists outside authored class progression
- arbitrary mechanical flags

### Backstory bonuses
- **2 skill proficiencies**
- **+1 to one specific skill chosen during setup**
- no contextual tags in V1

### Class system
V1 playable / focus classes:
- Fighter
- Rogue
- Wizard
- Cleric
- Merchant
- Blacksmith
- Alchemist

World class families may include later:
- Cleric
- Fighter
- Paladin
- Ranger
- Rogue
- Wizard
- Merchant
- Blacksmith
- Cook
- Gatherer
- Tailor
- Alchemist
- Farmer

Support-class rule:
- support classes are socially oppressed in-world
- support classes do **not** fight in normal world play
- when forced into danger, backend only allows:
  - run
  - hide
  - call for help

### Tracker relationship
- The new app is inspired by the SillyTavern tracker conceptually
- V1 does **not** need direct compatibility with old tracker saves

### Canon seeding
- Use a **curated manual vertical slice first**
- Do **not** start by auto-importing the entire lorebook into production tables
- Bulk import and cleanup can exist later as internal tooling, not as the first implementation path

### Initial content slice
Seed the first playable loop around:
- **Earth into Fantasy** opening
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
- **Sunggyu** — Rogue, rival, gets in the way of the user
- **Blacksmith Mentor** — Blacksmith, cheery, bright, friendly mentor to the user

Initial content target ranges:
- **8–12 monsters**
- **20–30 materials**
- **25–40 item/equipment templates**
- **12–20 recipe templates**
- **8–12 player-facing skills in the first progression slice**
- **5–8 consumables**
- **3–5 locations**
- **5–10 quests**
- **3–6 companion / major NPC cards**

This is a **vertical slice**, not a full-world conversion.

---

## Critical design beliefs

1. **State matters more than prose alone.**
2. **The app must outgrow prompt memory.**
3. **The backend owns truth.**
4. **The LLM should be used where language is actually useful.**
5. **Not everything needs to be fully simulated in V1.**
6. **Structured UI should carry most common actions.**
7. **Freeform text remains essential for creativity.**
8. **Authored mechanics are safer, more testable, and more shippable than runtime-generated mechanics.**

---

## User experience vision

### Main play screen
The main game screen should have three functional areas.

#### 1. Story feed / center pane
- AI narration
- player messages
- visible turn boundaries
- companion messages/interjections
- contextual prompts when helpful

#### 2. Input area / lower center
- freeform command box
- quick action buttons for common actions
- turn submit

#### 3. HUD / right pane
- persona summary
- HP / AC / conditions
- level / progression
- skills
- equipment
- inventory
- quests
- scene / location / target summary
- companion cards when present

This pane should feel like a real game interface, not a debug panel.

---

## Input model

Use a hybrid interaction model.

### A. Quick actions
Examples:
- Attack
- Guard
- Run
- Hide
- Drink Potion
- Use Thread Sight
- Ask Great Sage
- Rest
- Travel
- Call for Help

### B. Entity-driven actions
Clicking an item, skill, enemy, companion, or location should open a contextual action menu.

Examples:
- Bronze Dagger -> Attack / Throw / Equip / Inspect / Use with Thread Sight
- Healing Potion -> Drink / Inspect / Give
- Enemy -> Attack / Inspect / Target / Observe
- Companion -> Talk / Check Status / Give Item / Ask for Help
- Forge -> Craft / Inspect Materials / Ask Great Sage / Use Thread Sight

### C. Freeform text
The player can always type custom actions.
This is the source of creativity and surprise.

### Freeform routing rule (locked)

Apply these checks in order:

1. If the input came from a button click or entity menu → **bypass extraction entirely, handle directly**
2. If the typed input exactly matches a known command word (attack, run, hide, rest, guard, travel, craft, equip, inspect, give, talk) → **handle directly via backend heuristics**
3. If the typed input is longer than a single command word or does not match any known command → **send to extraction model**

If the extraction model returns `confidence: "low"`, the backend must ask the player to clarify rather than proceeding.

### Why this hybrid model exists
Pure freeform input is fragile.
Pure button-driven input kills the LLM magic.

The hybrid approach gives:
- less ambiguity
- easier state validation
- better UX
- stronger game feel
- lower extraction cost
- preserved player creativity

---

## Turn pipeline

A normal turn must follow this exact pipeline.

### Step 1 — Read campaign state
Read from SQLite: player state, scene state, relevant quests, recent history (last 5 turns), relevant canon entries, companion state if present.

### Step 2 — Capture player intent → `PlayerIntent`

```
PlayerIntent {
  source: "button" | "command-word" | "freeform-ai"
  actionType: "attack" | "run" | "hide" | "use-item" | "equip" | "craft" |
              "talk" | "inspect" | "give" | "rest" | "travel" | "call-for-help"
  targetId: string | null
  itemId: string | null
  rawText: string | null
}
```

### Step 3 — Resolve intent into candidate actions
- Button / command-word actions go directly to Step 4
- Freeform actions go through the extraction prompt first, then Step 4

### Step 4 — Backend resolves mechanics → `ResolvedResult`

```
ResolvedResult {
  success: boolean
  rejectionReason: string | null
  changes: [
    { type: "hp" | "item" | "quest" | "status" | "xp" | "cooldown", ... }
  ]
  rollDetails: {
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
  recentHistory: string[]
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

## Model roles

### Narration model
Responsible for:
- story prose
- NPC dialogue
- mood and pacing
- scene presentation
- flavor text
- unlock/discovery narration for authored content
- explaining Great Sage / Thread Sight observations in prose
- companion dialogue and companion proposed intent based on character cards
- in-world presentation of backend rejection reasons

### Extraction model
Responsible for:
- converting fuzzy prose into candidate structured actions
- helping classify freeform player intent
- returning a confidence level with every result

Important:
- extraction returns candidates, not truth
- extraction does not resolve mechanics
- extraction does not decide truth
- extraction is a fallback tool, not the default path for every turn
- low-confidence extraction results must prompt the player for clarification

### Backend rules layer
Responsible for:
- final validation
- combat resolution
- resource changes
- XP and thresholds
- cooldowns
- inventory legality
- skill unlock checks
- crafting legality
- quest progression
- persistent save state
- companion state
- RNG
- restricting support-class danger actions to run/hide/call for help
- producing `ResolvedResult` including rejection reasons

---

## Architectural principle

The model can describe.
The backend decides.

If narration and backend disagree, the backend wins.

---

## Data modeling stance

Split data into three categories.

### 1. Canonical authored data
Examples:
- class templates
- skill templates
- monster templates
- recipe templates
- item templates
- locations
- quests
- NPC / companion templates

### 2. Runtime campaign state
Examples:
- current HP / AC / statuses
- inventory instances
- equipped items
- quest progress
- discovered recipes
- unlocked skills
- relationship values
- current scene / location
- turn history

### 3. Editable card metadata
Examples:
- persona card fields
- companion personality/description/scenario/backstory/class
- user-authored RP framing fields

Do not mix card metadata with raw derived mechanics.

---

## Explicit anti-goals

Do not build V1 as:
- a universal GM engine
- a procedural content factory
- a full D&D simulator
- a multiplayer platform
- a mobile-native offline-hosted app
- a freeform stat editor for cheating mechanics

---

## Success criteria for V1

A successful V1 allows the user to:
- run the backend locally on laptop/desktop
- open the app from desktop browser or phone browser over LAN
- create/load a campaign
- edit persona and companion cards
- play through a Henesys-centered opening loop
- complete the first quests
- interact with Sunggyu and the Blacksmith Mentor
- fight Orange Mushrooms, Pigs, Ribbon Pigs, and Green Slimes using backend-resolved D&D-lite combat
- persist state across sessions
- feel like the RP layer and the game layer are working together instead of fighting each other

---

## Still-open decisions

These are intentionally still open and should not be guessed silently.
Stop and define these explicitly before any feature that depends on them:

- exact item/weapon stat tables for the first slice
- exact skill lists per class and level
- exact UI styling / visual art direction
- long-term packaging strategy for a future mobile app wrapper
