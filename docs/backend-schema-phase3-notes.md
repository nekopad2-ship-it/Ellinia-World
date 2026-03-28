# Backend Schema Phase 3 Notes

## What legacy mirrors were retired
- Quest runtime mirror retirement:
  - `quest_progress` is no longer used as active runtime authority.
  - Runtime acceptance/progress/completion writes now flow through canonical run-based tables only:
    - `quest_runs`
    - `campaign_quest_states`
    - `campaign_quest_step_states`
  - Legacy `quest_progress` rows are no longer written by the runtime quest pipeline.
- Companion runtime mirror retirement on touched paths:
  - Companion route writes now target `campaign_companion_states` only.
  - Resolver persistence no longer mirrors companion updates into legacy `companion_state`.
  - Touched readers in `systems`/`writer` paths now read canonical companion state.

## Mesos cleanup completed in this phase
- Touched runtime reward paths now award mesos from canonical quest rewards.
- Touched client HUD/economy displays use mesos semantics (`Mesos`) instead of gameplay gold terminology.
- Canonical quest/completion payload handling in touched paths remains mesos-first.

## Canonical world/travel hardening in this phase
- Campaign detail travel payload (`availableTravelDestinations`) is graph-backed for active slices using:
  - `world_locations`
  - `location_connections`
  - `location_facilities`
  - `campaign_location_unlocks`
  - `location_access_rules` (quest completion + min-level checks)
- Turn-time travel candidate checks in touched runtime paths now apply canonical access rules for destination eligibility.

## Canonically active slices after Phase 3
- Hardened: Henesys starter slice.
- Newly activated in canonical seed/runtime:
  - Nautilus Harbor slice
  - Perion entry slice (Outpost + Ridge)
- Activated entities include locations, facilities, shop nodes/stock templates, habitats, and structured quest templates/objective steps for these slices.

## API/runtime cleanup performed
- `/campaigns` and `/campaigns/:id` no longer crash on older local DBs missing canonical tables.
  - Added guarded canonical reads and legacy-safe fallbacks with sane defaults (`[]`/minimal location payload) where canonical child tables are absent.
- Campaign payload now exposes canonical-forward fields as first-class runtime data:
  - `questRuns`
  - `companionStates`
  - `followerAssignments`
  - `availableTravelDestinations`
- Companion/follower payload separation is preserved in touched service responses.

## Validation summary (Phase 3)
- Repeatable quest behavior:
  - run 1 accepted/completed
  - run 2 accepted for same template with incremented `run_index`
- Non-repeatable behavior:
  - second acceptance cleanly rejected after completion.
- Canonical quest authority:
  - active/completed state verified from run-based tables.
  - `quest_progress` remained at zero rows for newly exercised campaign runtime writes.
- Mesos rewards:
  - quest completion increased `player_state.mesos` as expected.
- Graph/travel payloads:
  - Henesys campaign payload showed canonical graph destinations including Nautilus.
- Slice activation checks:
  - canonical locations confirmed present for Henesys, Nautilus Harbor, and Perion Outpost.
  - Perion unlock row created from charter quest completion.
- Facility/shop decoupling:
  - facilities without shop nodes remain valid and present.
- Build checks:
  - `npm run build -w server` passed.
  - `npm run build -w client` passed.

## Remaining compatibility bridges
- Legacy `companion_state` and `quest_progress` tables still exist for transition safety/deletion compatibility, but are no longer intended as authoritative runtime sources.
- `player_state.gold` still exists as deprecated compatibility column while the broader app finishes mesos-only semantic cleanup.
- Legacy `locations` table is still used for some mechanics context (`is_safe`, `rest_eligible`, crafting stations) even as canonical graph tables drive travel semantics in active slices.

## Deferred to Phase 4
- Remove deprecated payload aliases once all consumers are canonical-only (for example `companionState` aliasing).
- Remove deprecated `gold` column after complete runtime/client/API semantic adoption of mesos.
- Continue migration from legacy mechanics-location assumptions toward canonical location runtime context where feasible.
- Expand canonical activation beyond current slices (for example Orbis/Celestia, Ellinia Town, Sleepywood entry) with the same incremental discipline.
- Consolidate and remove remaining legacy fallback branches after migration confidence window.

## Recommended next removal targets
1. Remove remaining legacy response aliases once client migration is complete.
2. Remove compatibility references to `player_state.gold` and finalize mesos-only naming across all payloads.
3. Remove dead legacy quest/companion fallback branches after confirming no external/local consumers depend on them.
4. Plan controlled retirement of legacy `locations` mechanics dependence by introducing canonical mechanics metadata strategy.
