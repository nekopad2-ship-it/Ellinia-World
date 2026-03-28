# AGENTS.md

## Mission for the next implementation block
Refactor Ellinia World toward a **chat-first narrative RPG** while preserving the existing backend-owned mechanics foundation.

The immediate objective is:
- keep the current campaign engine intact
- introduce the missing chat system primitives
- move the product closer to `{{user}}` ↔ `{{char}}` roleplay
- do this in safe, session-sized implementation slices

---

## Repo-specific truth
The current repo already has:
- a split client/server/shared architecture
- campaign persistence
- persona fields in player state
- backend turn resolution
- narration generation
- companions
- a story feed

The main gap is not “no architecture.”
The main gap is that the app still behaves like a **narrative turn log**, not a **roleplay chat application with an RPG engine underneath**.

Your job is to help close that gap without destabilizing the build.

---

## Core implementation stance

1. **Prefer additive changes first.**
   - Add new tables and types before deleting old ones.
   - Keep `turn_history` working while introducing transcript support.
   - Migrate in layers.

2. **Keep the backend authoritative.**
   - Mechanics do not move into the UI.
   - Chat persistence does not replace engine truth.
   - The model never becomes the state owner.

3. **Preserve current working flows where possible.**
   - Existing campaigns should not be casually broken.
   - Existing routes should only be changed when needed for the requested session.

4. **Do not overbuild abstractions.**
   - No multi-world platforming.
   - No generic plugin system.
   - No speculative provider layer.

5. **Use small vertical slices.**
   - Each session should be shippable or at least verifiable on its own.
   - Avoid giant half-finished rewrites.

---

## What to preserve from the current app
Preserve these principles:
- local-first localhost app
- backend-owned SQLite state
- authored mechanics
- combat formulas on the backend
- extraction and narration as separate prompt paths
- typed payloads in `shared`
- persona and character-card editing as RP metadata, not raw stat editing

---

## What to introduce next
Introduce these concepts gradually:
- `character_cards`
- `campaign_active_character`
- `chat_messages`
- chat-oriented turn result shapes
- active roleplay character selection
- transcript loading/rendering
- canon slice injection
- Great Sage and Thread Sight as authored systems

---

## Required implementation style

### When coding
- Prefer explicit types.
- Prefer plain readable functions.
- Prefer stable naming.
- Prefer schema-backed payloads.
- Prefer minimal UI state duplication.

### When changing API contracts
- update `shared` first or alongside the route
- keep names boring and obvious
- avoid ambiguous “data” or “payload” fields when a more specific name is possible

### When changing persistence
- be non-destructive where practical
- support existing data where reasonable
- keep schema extensions consistent with the current repo style

---

## Chat pivot rules

### Rule 1 — `{{char}}` is a first-class campaign concept
A campaign should be able to know who its active roleplay character is.
This is not the same thing as “currently active combat companion.”

### Rule 2 — transcript is first-class
A transcript is not just derived from `turn_history` cards.
It should be its own stored concept with explicit message roles.

### Rule 3 — narrator is optional glue, not the only voice
The app should move toward multi-role output:
- user
- char
- narrator
- great-sage
- system

### Rule 4 — character cards are not stat sheets
Character cards exist for RP metadata and prompt assembly.
Mechanics still come from authored backend rules and class templates.

### Rule 5 — canon injection must be selective
Do not dump the full lorebook into every prompt.
Inject only the relevant authored slices for the current turn.

---

## Session discipline
For every requested session:

1. inspect current relevant files
2. implement only that session’s scope
3. keep a clear boundary between completed and future work
4. leave short TODOs rather than silently expanding scope
5. return:
   - what changed
   - files changed
   - any migration or manual steps
   - any known limitations

Do not continue into later sessions unless explicitly asked.

---

## If the request is under-specified
When you need to choose:
1. choose the smaller slice
2. choose backend authority
3. choose compatibility with existing code
4. choose explicit typed schema over cleverness
5. choose future extensibility only when it costs almost nothing

---

## Near-term session roadmap
Assume the likely next sessions are:
1. schema + shared types for chat primitives
2. backend CRUD / read APIs for character cards and transcript
3. turn pipeline writes transcript messages
4. frontend transcript rendering + active character picker
5. canon slice injection backend layer
6. Great Sage + Thread Sight authored systems

Do not implement all of these at once.

---

## Anti-goals
Do not in this phase:
- replace the backend resolver with model freeform logic
- auto-import the whole lorebook into production tables
- hardcode Ken/Hoshi as universal truth
- turn companions and `{{char}}` into the same exact concept without thought
- build a giant prompt-management UI
- build full save migration tooling unless directly needed
- rewrite the whole frontend shell unnecessarily

---

## Definition of good output in this repo
Good output is:
- narrow
- typed
- inspectable
- compatible with current code
- easy to test manually
- obviously aligned with the chat-first pivot

Bad output is:
- huge speculative rewrites
- untyped blobs
- moving mechanics into prompts
- feature creep into unrelated systems
- hidden assumptions about future world scope
