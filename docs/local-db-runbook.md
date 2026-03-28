# Local DB Runbook

## Schema extensions for existing databases

When new additive columns are introduced, the canonical migration path for local development is server startup schema extension checks.

- The server runs `ensureSchemaExtensions()` on startup.
- This applies idempotent `CREATE TABLE IF NOT EXISTS` and `ALTER TABLE ... ADD COLUMN` extensions.
- Existing `server/ellinia.db` data is preserved; campaigns do not need to be recreated.

If your local DB still drifts (for example after long-lived branches), restart the server once after pulling latest changes so extensions are applied before hitting routes.
