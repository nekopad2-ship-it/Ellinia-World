# INSTRUCTIONS.md

## Project name
Ellinia World

## Current milestone
**Chat-first pivot**.

The next implementation phase is not about adding more random lore or more generic RPG widgets.
The next implementation phase is about turning the current app from:

- backend RPG with a narrative turn log

into:

- a SillyTavern-style **`{{user}}` ↔ `{{char}}` roleplay chat** with a backend-owned RPG engine underneath.

This means the center of the product is now:
- persistent persona
- persistent active character card
- chat transcript
- backend-resolved mechanics
- authored canon injection
- optional narrator / Great Sage support

The player should feel like they are inside a **chat-driven RP session** with systemic consequences, not reading a combat log with prose attached.

---

## Product truth for this milestone
Ellinia World should feel like:

> a private Summoned One HUD layered over a persistent character-chat RPG with backend-owned mechanics and authored canon

The user is playing a campaign, but the **primary interface experience** should now be the conversation between:
- `{{user}}` = player persona
- `{{char}}` = active roleplay character card

The RPG engine remains underneath as the source of truth.

---

## Non-negotiable rules

1. **Backend state is authoritative.**
   - HP, AC, cooldowns, inventory, quest progression, companion state, relationship state, discoveries, and legality are backend-owned.
   - The LLM describes. The backend decides.

2. **The LLM is not the mechanics layer.**
   - No runtime invention of new mechanical systems.
   - No model-authored skill creation.
   - No model-authored recipe creation.
   - No model-side mutation of state without backend validation.

3. **Do not hardcode Ken or Hoshi as product truths.**
   - The lorebook may use example names.
   - The app must support user-created persona and character cards.
   - Seeded characters are examples for a vertical slice, not universal truths.

4. **Do not bulk-import the entire lorebook into runtime tables.**
   - Use a curated manual vertical slice.
   - Build a backend canon-selection layer that injects only relevant authored context.

5. **Do not rewrite the whole app at once.**
   - Preserve the current working build.
   - Implement the chat pivot in small safe slices.
   - Favor additive, non-breaking changes first.

6. **One session = one coherent slice.**
   - Each Codex session should produce one bounded result.
   - Do not silently implement later planned sessions.

---

## Locked stack
- Frontend: React + TypeScript + Vite
- Backend: Node + TypeScript + Fastify
- Database: SQLite
- ORM: Drizzle
- Validation: Zod
- Client state: Zustand
- Async/data fetching: TanStack Query
- Styling: Tailwind CSS
- Model provider: DeepSeek official API only
- Narration model: `deepseek-chat`
- Extraction model: `deepseek-chat`

---

## Architectural direction for the pivot

### Keep
- backend-resolved combat
- authored templates
- seeded RNG
- current campaign state model
- current persona editing foundation
- current companions foundation

### Add
- first-class **character card** data model
- first-class **active `{{char}}` selection per campaign**
- first-class **chat message transcript**
- backend prompt assembly for chat turns
- backend canon slicing / relevant lore injection
- optional message roles such as narrator and Great Sage

### De-emphasize
- the current “turn log card” feeling
- narration as a single block only
- companions as the only available RP characters

---

## Data model stance for this phase
Split data into four categories.

### 1. Canonical authored data
Examples:
- class templates
- skill templates
- monster templates
- recipe templates
- item templates
- locations
- quests
- seeded NPC / companion templates
- authored canon slices

### 2. Runtime campaign state
Examples:
- HP / AC / statuses
- inventory instances
- quest progress
- equipped items
- unlocked skills
- relationship values
- location / scene
- encounter state
- turn history

### 3. Editable card metadata
Examples:
- persona fields
- character card fields
- RP framing fields

### 4. Chat transcript state
Examples:
- user messages
- `{{char}}` replies
- narrator lines
- Great Sage lines
- per-message metadata

Do not collapse these categories into one generic blob.

---

## Current implementation priority order
Implement in this exact order unless explicitly changed.

1. **Chat-capable schema and shared types**
2. **Backend APIs for character cards and transcript loading**
3. **Turn pipeline persistence for chat messages**
4. **Frontend chat transcript and active character selection**
5. **Canon injection layer**
6. **Great Sage + Thread Sight authored systems**

Do not jump ahead unless the current session explicitly requires it.

---

## Chat system target
A normal campaign should support:
- one persona (`{{user}}`)
- one active roleplay character (`{{char}}`)
- optional narrator output
- optional Great Sage output
- persistent transcript across sessions

The center pane should eventually read like a roleplay conversation, not a sequence of system event cards.

---

## Message roles target
Support at least these roles:
- `user`
- `char`
- `narrator`
- `great-sage`
- `system`

Use explicit typed roles, not inferred UI styling.

---

## Character card policy
Character cards in this phase should support:
- name
- personality
- description
- scenario
- backstory
- class
- portrait
- seeded or user-created source marker

Do not expose raw stat cheating UI.
Do not let card editing directly mutate derived mechanics.

---

## Prompt assembly direction
Prompt assembly must stay backend-centralized.

The backend should eventually be able to assemble turn prompts from:
- persona card
- active `{{char}}` card
- current scene context
- relevant authored canon slices
- recent transcript window
- backend-resolved result

The UI must not assemble the real prompt.

---

## Great Sage and Thread Sight policy
These are **authored systems**, not generic vibes.

### Great Sage
Should eventually function as:
- a bounded special voice
- a distinct message role or visibly distinct output mode
- a backend-triggered or explicitly-invoked support system
- a source of observation and strategic interpretation of already-authored truths

### Thread Sight
Should eventually function as:
- a structured inspect / reveal / analysis action
- backend-authorized
- limited to authored content
- useful on enemies, items, materials, stations, and scene details

Do not make either one a generic “the AI can say anything” button.

---

## Codex working protocol
When implementing a session:

1. Inspect the current files that matter.
2. Keep changes narrowly scoped to the requested session.
3. Preserve current behavior unless the session explicitly changes it.
4. Prefer additive migrations and compatibility shims over destructive rewrites.
5. Return a concise change summary.
6. List exact files changed.
7. List any follow-up debt or TODOs, but do not implement them unless asked.

If something is ambiguous:
- choose the smaller implementation
- preserve backend authority
- preserve the current stack
- do not invent product goals beyond this file

---

## Explicit anti-goals for this milestone
Do not build this phase as:
- a pure clone of SillyTavern
- a generic chat shell
- a lorebook auto-import pipeline
- a full world encyclopedia UI
- a multiplayer chat system
- a full JRPG party tactics system
- a model-driven mechanics sandbox

---

## Success criteria for this milestone
This phase is successful when:
- a campaign can persist an active `{{char}}`
- the app can store and load a chat transcript
- turns can write chat-role messages in addition to engine state
- the center experience starts feeling like `{{user}}` ↔ `{{char}}` chat
- the backend remains the source of truth for mechanics
- later Great Sage / Thread Sight work becomes easy to plug in
