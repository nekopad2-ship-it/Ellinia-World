import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { db } from "../db/client.js";
import { campaigns, classTemplates, personaProfiles } from "../db/schema.js";

const personaBodySchema = z.object({
  name: z.string().trim().min(1),
  personality: z.string().trim().min(1),
  description: z.string().trim().min(1),
  scenario: z.string().trim().min(1),
  backstory: z.string().trim().min(1),
  classId: z.string().trim().min(1)
});

const personaPatchSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    personality: z.string().trim().min(1).optional(),
    description: z.string().trim().min(1).optional(),
    scenario: z.string().trim().min(1).optional(),
    backstory: z.string().trim().min(1).optional(),
    classId: z.string().trim().min(1).optional()
  })
  .strict();

const personaIdParamSchema = z.object({
  id: z.string().min(1)
});

export const personasRoute: FastifyPluginAsync = async (app) => {
  app.get("/api/personas", async (_, reply) => {
    try {
      const rows = await db
        .select({
          id: personaProfiles.id,
          name: personaProfiles.name,
          personality: personaProfiles.personality,
          description: personaProfiles.description,
          scenario: personaProfiles.scenario,
          backstory: personaProfiles.backstory,
          classId: personaProfiles.classId,
          createdAt: personaProfiles.createdAt,
          updatedAt: personaProfiles.updatedAt
        })
        .from(personaProfiles)
        .orderBy(desc(personaProfiles.updatedAt), asc(personaProfiles.name));

      return reply.status(200).send(rows);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load personas." });
    }
  });

  app.post("/api/personas", async (request, reply) => {
    const bodyResult = personaBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    try {
      const body = bodyResult.data;
      const [classRow] = await db
        .select({ id: classTemplates.id })
        .from(classTemplates)
        .where(eq(classTemplates.id, body.classId))
        .limit(1);
      if (!classRow) return reply.status(404).send({ error: "Class not found." });

      const id = crypto.randomUUID();
      await db.insert(personaProfiles).values({
        id,
        name: body.name,
        personality: body.personality,
        description: body.description,
        scenario: body.scenario,
        backstory: body.backstory,
        classId: body.classId
      });

      const [created] = await db
        .select()
        .from(personaProfiles)
        .where(eq(personaProfiles.id, id))
        .limit(1);
      return reply.status(201).send(created);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to create persona." });
    }
  });

  app.patch("/api/personas/:id", async (request, reply) => {
    const paramsResult = personaIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }
    const bodyResult = personaPatchSchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }
    if (Object.keys(bodyResult.data).length === 0) {
      return reply.status(400).send({ error: "Patch body cannot be empty." });
    }

    const { id } = paramsResult.data;
    const patch = bodyResult.data;

    try {
      const [existing] = await db
        .select({ id: personaProfiles.id })
        .from(personaProfiles)
        .where(eq(personaProfiles.id, id))
        .limit(1);
      if (!existing) return reply.status(404).send({ error: "Persona not found." });

      if (patch.classId) {
        const [classRow] = await db
          .select({ id: classTemplates.id })
          .from(classTemplates)
          .where(eq(classTemplates.id, patch.classId))
          .limit(1);
        if (!classRow) return reply.status(404).send({ error: "Class not found." });
      }

      await db
        .update(personaProfiles)
        .set({
          ...patch,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(personaProfiles.id, id));

      const [updated] = await db
        .select()
        .from(personaProfiles)
        .where(eq(personaProfiles.id, id))
        .limit(1);
      return reply.status(200).send(updated);
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to update persona." });
    }
  });

  app.delete("/api/personas/:id", async (request, reply) => {
    const paramsResult = personaIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id } = paramsResult.data;

    try {
      const [existing] = await db
        .select({ id: personaProfiles.id })
        .from(personaProfiles)
        .where(eq(personaProfiles.id, id))
        .limit(1);
      if (!existing) return reply.status(404).send({ error: "Persona not found." });

      const [linked] = await db
        .select({ count: sql<number>`count(*)` })
        .from(campaigns)
        .where(and(eq(campaigns.personaId, id)));
      if ((linked?.count ?? 0) > 0) {
        return reply.status(409).send({
          error: "Persona is currently attached to one or more campaigns."
        });
      }

      await db.delete(personaProfiles).where(eq(personaProfiles.id, id));
      return reply.status(200).send({ success: true });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to delete persona." });
    }
  });
};
