import type { FastifyPluginAsync } from "fastify";
import { db } from "../db/client.js";
import {
  classTemplates,
  itemTemplates,
  locationFacilities,
  locations,
  monsterTemplates,
  questTemplates,
  skillTemplates,
  worldLocations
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
      const worldRows = await db.select().from(worldLocations);
      const facilityRows = await db.select().from(locationFacilities);
      const legacyRows = await db.select().from(locations);
      const legacyById = new Map(legacyRows.map((row) => [row.id, row] as const));
      const facilitiesByLocation = new Map<string, typeof facilityRows>();
      for (const facility of facilityRows) {
        const bucket = facilitiesByLocation.get(facility.locationId) ?? [];
        bucket.push(facility);
        facilitiesByLocation.set(facility.locationId, bucket);
      }

      return reply.status(200).send(
        worldRows.map((row) => {
          const legacy = legacyById.get(row.id);
          return {
            ...row,
            legacy: legacy
              ? {
                  isSafe: legacy.isSafe,
                  restEligible: legacy.restEligible,
                  craftingStations: legacy.craftingStations
                }
              : null,
            facilities: facilitiesByLocation.get(row.id) ?? []
          };
        })
      );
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
