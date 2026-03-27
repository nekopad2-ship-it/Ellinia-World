import type { FastifyPluginAsync } from "fastify";
import { db } from "../db/client.js";
import {
  classTemplates,
  itemTemplates,
  locations,
  monsterTemplates,
  questTemplates,
  skillTemplates
} from "../db/schema.js";

export const referenceRoute: FastifyPluginAsync = async (app) => {
  app.get("/classes", async (_, reply) => {
    try {
      const rows = await db.select().from(classTemplates);
      return reply.status(200).send(rows);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load classes." });
    }
  });

  app.get("/monsters", async (_, reply) => {
    try {
      const rows = await db.select().from(monsterTemplates);
      return reply.status(200).send(rows);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load monsters." });
    }
  });

  app.get("/items", async (_, reply) => {
    try {
      const rows = await db.select().from(itemTemplates);
      return reply.status(200).send(rows);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load items." });
    }
  });

  app.get("/locations", async (_, reply) => {
    try {
      const rows = await db.select().from(locations);
      return reply.status(200).send(rows);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load locations." });
    }
  });

  app.get("/quests", async (_, reply) => {
    try {
      const rows = await db.select().from(questTemplates);
      return reply.status(200).send(rows);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load quests." });
    }
  });

  app.get("/skills", async (_, reply) => {
    try {
      const rows = await db.select().from(skillTemplates);
      return reply.status(200).send(rows);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load skills." });
    }
  });
};
