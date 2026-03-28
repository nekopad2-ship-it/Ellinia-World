import "dotenv/config";
import { mkdirSync } from "node:fs";
import path from "node:path";
import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { ensureSchemaExtensions } from "./db/ensureSchemaExtensions.js";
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
import { settingsRoute } from "./routes/settings.js";
import { presetsRoute } from "./routes/presets.js";
import { personasRoute } from "./routes/personas.js";

const MAX_PORTRAIT_UPLOAD_BYTES = 8 * 1024 * 1024;
const SAFE_BODY_LIMIT_BYTES = 10 * 1024 * 1024;

const app = Fastify({
  logger: true,
  bodyLimit: SAFE_BODY_LIMIT_BYTES
});
const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? "0.0.0.0";

await app.register(cors, {
  origin: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"]
});
await app.register(multipart, {
  limits: {
    fileSize: MAX_PORTRAIT_UPLOAD_BYTES
  }
});
const uploadsRoot = path.join(process.cwd(), "uploads");
mkdirSync(uploadsRoot, { recursive: true });
await app.register(fastifyStatic, {
  root: uploadsRoot,
  prefix: "/uploads/"
});

await ensureSchemaExtensions();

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
await app.register(settingsRoute);
await app.register(presetsRoute);
await app.register(personasRoute);
if (process.env.NODE_ENV !== "production") {
  await app.register(debugRoute);
}

app.setErrorHandler((error, request, reply) => {
  const code = (error as { code?: string }).code;
  const tooLarge =
    code === "FST_ERR_CTP_BODY_TOO_LARGE" ||
    code === "FST_REQ_FILE_TOO_LARGE" ||
    code === "FST_FILES_LIMIT";

  if (tooLarge) {
    return reply.status(413).send({
      code: "payload_too_large",
      error: `Upload exceeds the ${Math.floor(MAX_PORTRAIT_UPLOAD_BYTES / (1024 * 1024))}MB limit.`
    });
  }

  const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
  if (statusCode >= 500) {
    request.log.error(error);
    return reply.status(statusCode).send({ error: "Internal server error." });
  }

  const message = error instanceof Error ? error.message : "Request failed.";
  return reply.status(statusCode).send({ error: message });
});

try {
  await app.listen({ port: PORT, host: HOST });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
