import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import { healthRoute } from "./routes/health.js";
import { campaignsRoute } from "./routes/campaigns.js";
import { turnsRoute } from "./routes/turns.js";
import { referenceRoute } from "./routes/reference.js";
import { encounterRoute } from "./routes/encounter.js";
import { questsRoute } from "./routes/quests.js";
import { skillsRoute } from "./routes/skills.js";
import { debugRoute } from "./routes/debug.js";
import { companionsRoute } from "./routes/companions.js";
import "./db/client.js";

const app = Fastify({ logger: true });
const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? "0.0.0.0";

await app.register(cors, {
  origin: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"]
});

await app.register(healthRoute);
await app.register(campaignsRoute);
await app.register(turnsRoute);
await app.register(referenceRoute);
await app.register(encounterRoute);
await app.register(questsRoute);
await app.register(skillsRoute);
await app.register(companionsRoute);
if (process.env.NODE_ENV !== "production") {
  await app.register(debugRoute);
}

try {
  await app.listen({ port: PORT, host: HOST });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
