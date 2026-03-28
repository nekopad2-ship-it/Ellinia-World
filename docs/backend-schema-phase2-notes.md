# Backend Schema Phase 2 Notes

## What was cut over
- Quest runtime authority moved to run-based canonical tables:
  - writes and reads now go through `quest_runs`, `campaign_quest_states`, and `campaign_quest_step_states`.
  - quest acceptance now creates incrementing `run_index` values per `(campaign, template)`.
  - repeatable and non-repeatable behavior is enforced in backend acceptance rules.
- Turn-time quest progress/completion now updates canonical quest state:
  - resolver persistence applies patches to run-based tables.
  - completion updates `quest_runs` status and timestamps.
  - quest completion now awards mesos (plus XP) from canonical quest template rewards.
- Mesos cutover in touched runtime/client paths:
  - campaign creation initializes `player_state.mesos`.
  - HUD now displays mesos.
  - quest board shows mesos rewards.
  - touched backend quest reward writes update mesos as canonical currency.
- Companion/follower split adopted in touched runtime payloads and services:
  - campaign state uses `campaign_companion_states` for companion runtime payloads.
  - companion route activation/deactivation/talk/portrait updates canonical companion runtime table.
  - campaign payload now includes `followerAssignments` from `campaign_follower_assignments`.
- Henesys-first canonical seed activation implemented:
  - seeded canonical nation/location graph for Henesys slice.
  - seeded facilities: Grand Hall, Farrow Inn, Dokyeom's Forge, Henesys Apothecary.
  - seeded shop nodes/stock templates for slice services.
  - seeded dungeon template and monster habitats for early areas/Ant Tunnel.
  - seeded starter quest templates with structured objective steps.
- Minimal graph-aware travel adoption:
  - campaign payload now returns `availableTravelDestinations` from canonical connections + unlock state.
  - turn travel resolution uses canonical location candidates and unlock status in the slice.

## Legacy compatibility still in place
- `quest_progress` remains as compatibility mirror only (kept synced from canonical writes for old readers).
- `companion_state` remains mirrored from canonical companion writes for legacy routes not yet migrated.
- `locations` remains as mechanics context backing `scene_state` (`is_safe`, `rest_eligible`, crafting stations) while canonical `world_locations` drives graph semantics.
- `gold` is still present as deprecated column for compatibility; touched writes now target mesos.

## Compatibility shims added in Phase 2
- `runtime/questRuntime.ts` adapter layer:
  - canonical acceptance/listing/progress update helpers.
  - fallback step bootstrap for quest templates missing structured steps.
  - compatibility projection (`progressJson`) for existing client quest UI.
- Campaign payload compatibility:
  - keeps `questProgress` and `companionState` fields for existing client code.
  - adds canonical-forward fields (`questRuns`, `followerAssignments`, `availableTravelDestinations`).
- Companion route compatibility:
  - canonical writes first; legacy `companion_state` mirrors maintained.

## Validation summary
- Repeatable quest flow validated:
  - accept run 1, complete run 1, re-accept run 2 for same template.
- Non-repeatable rejection validated:
  - second acceptance rejected after completion.
- Canonical run state validated as active/completed quest source.
- Mesos reward application validated on quest completion.
- Facility/shop decoupling validated (`fac-grand-hall` has no required `shop_node`).
- Build checks passed:
  - `npm run build -w server`
  - `npm run build -w client`

## Phase 3 must-do follow-ups
1. Remove legacy quest/companion mirrors once remaining readers are migrated (`quest_progress`, `companion_state`).
2. Move `scene_state.location_id` and related mechanics context fully onto canonical location/runtime structures.
3. Expand quest step runtime beyond current practical combat-first handling (full delivery/escort/investigation turn integration).
4. Complete mesos cutover by removing all remaining `gold` semantic dependencies and deprecated fields.
5. Expand travel/access-rule enforcement beyond immediate connection + unlock checks to broader canonical rule types.

## Post-Phase 2 Regression Hotfix
- Regression: `GET /campaigns` returned HTTP 500 on older local DBs that had not applied canonical migrations.
- Root cause: list query unconditionally joined `world_locations`, causing SQLite error `no such table: world_locations`.
- Fix: route now falls back to a legacy-safe list query (using `locations` only) when canonical table is missing, returning 200 with sane campaign rows instead of crashing.
