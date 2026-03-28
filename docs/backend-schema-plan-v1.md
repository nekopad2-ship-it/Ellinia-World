# Backend Schema Plan V1

## 1. Executive summary
- Ellinia World moves from prototype-first schema to one canonical backend schema.
- The existing schema is insufficient because locations are flat, quests are narrow enum + JSON, companions/followers are conflated, and repeatables are constrained by legacy runtime patterns.
- `ellinia_lorebook_converted_seed.md` is now the canonical world-data source for authored world structure.

## 2. Architectural stance
- One schema, not two databases.
- Canon template layer: authored world canon and static templates.
- Campaign runtime layer: per-campaign state and progression.
- Mechanical/system layer: combat/class/item/system templates.
- Backend remains authoritative; LLM output is advisory only.

## 3. Proposed table/domain map
- Canon template:
  - `nations`
  - `world_locations`
  - `location_facilities`
  - `location_connections`
  - `location_access_rules`
  - `dungeon_templates`
  - `monster_templates` (reuse)
  - `monster_habitats`
  - `npc_templates` (reuse)
  - `companion_templates`
  - `follower_templates`
  - `shop_nodes`
  - `shop_stock_templates`
  - `festival_templates`
  - `weather_rules`
  - `economy_rules`
  - `quest_templates`
  - `quest_objective_steps`
- Campaign runtime:
  - `quest_runs`
  - `campaign_quest_states`
  - `campaign_quest_step_states`
  - `campaign_location_unlocks`
  - `campaign_world_events`
  - `campaign_follower_assignments`
  - `campaign_companion_states`
- Mechanical/system:
  - `class_templates`, `skill_templates`, `item_templates`, `recipe_templates` (reuse)

## 4. Existing schema migration map
- Keep:
  - core mechanical template tables, campaign/chat/transcript/memory tables.
- Rename (canonical direction):
  - `gold -> mesos`.
- Split:
  - `locations -> world_locations + location_facilities + location_connections + location_access_rules`.
  - companion model -> `companion_templates` + `follower_templates` + split runtime tables.
  - quest persistence -> `quest_templates + quest_objective_steps + quest_runs + campaign_quest_*`.
- Replace:
  - hardcoded location habitat/enemy mappings with `monster_habitats`.
- Deprecate:
  - `quest_progress`, `companion_state`, and `locations` as long-term canonical runtime sources.

## 5. Recommended column design
- Use explicit PK/FK across all new domains.
- Repeatables:
  - `quest_runs` with unique `(campaign_id, quest_template_id, run_index)`.
  - runtime keyed by `quest_run_id` (`campaign_quest_states`, `campaign_quest_step_states`).
- Bounded polymorphism:
  - `location_access_rules`: exactly one of location/connection/dungeon target columns.
  - `monster_habitats`: exactly one of world location or dungeon target columns.
  - `campaign_world_events`: exactly one of location/connection/dungeon target columns.
  - enforce with DB CHECK constraints.
- Nations/location capitals:
  - `nations.capital_location_id` starts nullable to avoid circular migration pain.
  - seed order: nations -> locations -> capital backfill.

## 6. Quest model recommendation
- Keep small top-level kind (`quest_kind`) and compatibility `quest_type`.
- Add structured steps in `quest_objective_steps`.
- Keep rewards, rank hints, and follower involvement on `quest_templates`.
- Track repeatables through `quest_runs` and runtime through `campaign_quest_*` tables.

## 7. Special region / unlock model
- Canonical existence in `world_locations`/`dungeon_templates`.
- Unlock and discovery in `campaign_location_unlocks`.
- Event-driven access in `campaign_world_events` and `location_access_rules`.
- Supports Temple of Time, Ludus Lake, Crimson Throne, and Rift Zones as special-access regions.

## 8. Companion vs follower model
- Canonical NPC identity remains in `npc_templates`.
- Permanent recruitables: `companion_templates`.
- Temporary allies: `follower_templates`.
- Runtime separation:
  - permanent progression: `campaign_companion_states`
  - temporary lifecycle: `campaign_follower_assignments`
- Follower templates should reference canonical NPC rows when applicable.

## 9. Economy / shop model
- Mesos is the canonical currency.
- Facilities and shops are separate domains.
- Shop inventory/services are authored via `shop_stock_templates`.
- Economy policies are authored in `economy_rules`.

## 10. Festival / weather / world-state model
- Canon templates:
  - `festival_templates`
  - `weather_rules`
- Runtime effects/events:
  - `campaign_world_events`
- V1 stays season-first; no speculative live simulation scheduler.

## 11. First implementation slice
- Henesys-first canonical support includes:
  - Henesys Market
  - Grand Hall
  - Farrow Inn
  - Dokyeom's Forge
  - Henesys Apothecary
  - nearby fields
  - Ant Tunnel
  - early monsters
  - starter quests

## 12. Deferred decisions / open questions
- Full runtime adoption in routes and turn flow.
- Full world import and non-Henesys region activation.
- Legacy table retirement timing and compatibility horizon.
- Dynamic stock/rotation behavior for campaign shop stock.

## 13. Implementation order
1. Schema foundations (new canonical + runtime split tables).
2. Additive migrations and minimal backfill for mesos, quest runs, and companion runtime split.
3. Shared/backend type additions.
4. API/runtime integration in follow-up phase.
5. Henesys slice activation on canonical tables.
6. Later world expansion and legacy table retirement.
