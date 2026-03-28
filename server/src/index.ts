import "dotenv/config";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { db } from "./db/client.js";
import { healthRoute } from "./routes/health.js";
import { campaignsRoute } from "./routes/campaigns.js";
import { turnsRoute } from "./routes/turns.js";
import { referenceRoute } from "./routes/reference.js";
import { encounterRoute } from "./routes/encounter.js";
import { questsRoute } from "./routes/quests.js";
import { skillsRoute } from "./routes/skills.js";
import { debugRoute } from "./routes/debug.js";
import { companionsRoute } from "./routes/companions.js";
import { writerRoute } from "./routes/writer.js";
import { systemsRoute } from "./routes/systems.js";

const app = Fastify({ logger: true });
const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? "0.0.0.0";

await app.register(cors, {
  origin: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"]
});
await app.register(multipart);
const uploadsRoot = path.join(process.cwd(), "uploads");
mkdirSync(uploadsRoot, { recursive: true });
await app.register(fastifyStatic, {
  root: uploadsRoot,
  prefix: "/uploads/"
});

await app.register(healthRoute);
await app.register(campaignsRoute);
await app.register(turnsRoute);
await app.register(referenceRoute);
await app.register(encounterRoute);
await app.register(questsRoute);
await app.register(skillsRoute);
await app.register(companionsRoute);
await app.register(writerRoute);
await app.register(systemsRoute);
if (process.env.NODE_ENV !== "production") {
  await app.register(debugRoute);
}

await db.run(sql.raw(`
  CREATE TABLE IF NOT EXISTS campaign_memory_summary (
    campaign_id TEXT PRIMARY KEY,
    summary_text TEXT NOT NULL,
    based_on_turn_number INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
  )
`));

try {
  await app.listen({ port: PORT, host: HOST });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
