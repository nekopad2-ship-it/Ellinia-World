import type { FastifyPluginAsync } from "fastify";
import { healthResponseSchema, type HealthResponse } from "@ellinia/shared";

export const healthRoute: FastifyPluginAsync = async (app) => {
  app.get("/health", async () => {
    const payload: HealthResponse = { status: "ok" };
    return healthResponseSchema.parse(payload);
  });
};
