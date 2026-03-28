# Backend Schema Phase 1 Notes

## Implemented now
- Added canonical/template foundations:
  - `nations`, `world_locations`, `location_facilities`, `location_connections`, `location_access_rules`, `dungeon_templates`, `monster_habitats`, `companion_templates`, `follower_templates`, `shop_nodes`, `shop_stock_templates`, `festival_templates`, `weather_rules`, `economy_rules`, `quest_objective_steps`.
- Extended `quest_templates` for hybrid canonical model (`quest_kind`, repeatability/reward/rank/follower metadata) while preserving legacy compatibility fields.
- Added campaign/runtime foundations:
  - `quest_runs`, `campaign_quest_states`, `campaign_quest_step_states`, `campaign_location_unlocks`, `campaign_world_events`, `campaign_follower_assignments`, `campaign_companion_states`.
- Added canonical currency bridge:
  - `player_state.mesos` with compatibility retention of legacy `gold`.
- Added additive migration backfills:
  - `player_state.mesos <- player_state.gold`
  - `quest_runs` and `campaign_quest_states` from legacy `quest_progress`
  - `companion_templates` from `npc_templates.is_companion = 1`
  - `campaign_companion_states` from legacy `companion_state`
- Enforced bounded polymorphic integrity with DB CHECK constraints:
  - `location_access_rules`, `monster_habitats`, `campaign_world_events`.

## Legacy structure classification
- Keep:
  - mechanical templates (`class_templates`, `skill_templates`, `item_templates`, `recipe_templates`)
  - core runtime/chat tables outside this phase scope.
- Rename:
  - `gold -> mesos` (compatibility bridge in place; runtime cutover deferred).
- Split:
  - location model into `world_locations` + facilities/connections/access-rules
  - companion/follower model into canonical templates + split runtime tables
  - quest runtime into templates/steps + run/history + per-run state tables.
- Replace:
  - legacy quest persistence path as canonical source (`quest_progress` is now compatibility-only).
- Deprecate:
  - `locations`, `quest_progress`, `companion_state`, and `player_state.gold` as long-term canonical sources.

## Deferred intentionally
- Full route-level runtime adoption of new quest run and step-state tables.
- Full travel graph enforcement (`world_locations` + `location_connections` + access rules) in turn/runtime routes.
- Full migration of runtime companion/follower behavior from legacy `companion_state` APIs.
- Full canonical world import and non-Henesys activation.
- Removal of legacy fields/tables (`gold`, `locations`, `quest_progress`, `companion_state`).

## Legacy compatibility risks
- Runtime still reads legacy tables in many routes; canonical tables are additive in Phase 1.
- `gold` and `mesos` coexist temporarily; drift risk exists until runtime writes switch to mesos-first.
- `quest_progress` and `quest_runs` coexist temporarily; dual-source risk exists until route integration is completed.
- Companion runtime currently spans legacy and canonical tables until follow-up integration.
- Some local DBs were created outside migration journaling; full `drizzle-kit migrate` replays `0000+` and can fail on existing tables. Phase 1 SQL (`0006`) is additive and validated when applied directly to an existing DB copy.

## Validation status
1. Migration generation:
   - `drizzle:generate` completed and produced `0006` artifacts.
2. Migration apply:
   - Fresh DB: pass (full migration chain).
   - Existing local DB copy: additive phase migration SQL applied successfully (`0006` direct apply).
3. Bounded polymorphic CHECK constraints:
   - pass for valid single-target rows.
   - reject invalid zero-target and multi-target rows.
4. Repeatable quest runs:
   - run 1 insert + completion + run 2 insert for same `(campaign_id, quest_template_id)` verified.
   - `run_index` increment and run history preservation verified.
5. Runtime split integrity:
   - follower assignment and companion runtime rows validated independently in their own tables.
6. Facility/shop decoupling:
   - facility inserted without any linked `shop_node`.
7. Special-region unlock scaffolding:
   - special-access world location plus locked per-campaign unlock row validated.
8. Build:
   - `npm run build -w server`: pass
   - `npm run build -w client`: pass

## Follow-up tasks (runtime/API integration)
1. Migrate quest acceptance/completion flows to `quest_runs` + `campaign_quest_*`.
2. Switch travel resolution to canonical world graph and campaign unlock checks.
3. Split companion/follower APIs to canonical runtime tables.
4. Switch economy/runtime payloads from `gold` to `mesos` end-to-end.
5. Retire legacy compatibility tables after migration confidence period.
