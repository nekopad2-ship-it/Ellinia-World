import { desc, eq, sql } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import {
  campaignIdParamSchema,
  createCampaignBodySchema
} from "@ellinia/shared";
import { db } from "../db/client.js";
import {
  campaigns,
  classTemplates,
  companionState,
  inventoryItems,
  locations,
  npcTemplates,
  playerState,
  questProgress,
  sceneState,
  turnHistory,
  unlockedSkills
} from "../db/schema.js";

type StartingStats = {
  hpMax: number;
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
};

const baseStats = {
  strength: 10,
  dexterity: 10,
  constitution: 10,
  intelligence: 10,
  wisdom: 10,
  charisma: 10
};

function deriveStartingStats(primaryAttackStat: string): StartingStats {
  const stats: StartingStats = {
    hpMax: 30,
    ...baseStats
  };

  if (primaryAttackStat === "str") stats.strength = 12;
  if (primaryAttackStat === "dex") stats.dexterity = 12;
  if (primaryAttackStat === "int") stats.intelligence = 12;
  if (primaryAttackStat === "wis") stats.wisdom = 12;
  if (primaryAttackStat === "none") stats.charisma = 12;

  stats.constitution = 11;
  return stats;
}

export const campaignsRoute: FastifyPluginAsync = async (app) => {
  app.post("/campaigns", async (request, reply) => {
    const bodyResult = createCampaignBodySchema.safeParse(request.body);
    if (!bodyResult.success) {
      return reply.status(400).send({ error: bodyResult.error.flatten() });
    }

    try {
      const body = bodyResult.data;

      const classRow = await db
        .select()
        .from(classTemplates)
        .where(sql`lower(${classTemplates.name}) = lower(${body.className})`)
        .limit(1);

      if (!classRow[0]) {
        return reply.status(404).send({ error: "Class not found." });
      }

      const starterLocation = await db
        .select()
        .from(locations)
        .where(eq(locations.id, "henesys-town"))
        .limit(1);

      if (!starterLocation[0]) {
        return reply
          .status(404)
          .send({ error: "Starter location henesys-town not found." });
      }

      const campaignId = crypto.randomUUID();
      const playerStateId = crypto.randomUUID();
      const sceneStateId = crypto.randomUUID();
      const stats = deriveStartingStats(classRow[0].primaryAttackStat);
      const classId = classRow[0].id;

      const starterLoadout: Record<
        string,
        Array<{ itemTemplateId: string; isEquipped: boolean; quantity: number }>
      > = {
        fighter: [
          { itemTemplateId: "iron-sword", isEquipped: true, quantity: 1 },
          { itemTemplateId: "leather-armor", isEquipped: true, quantity: 1 }
        ],
        rogue: [
          { itemTemplateId: "bronze-dagger", isEquipped: true, quantity: 1 },
          { itemTemplateId: "leather-armor", isEquipped: true, quantity: 1 }
        ],
        wizard: [{ itemTemplateId: "wooden-staff", isEquipped: true, quantity: 1 }],
        cleric: [{ itemTemplateId: "wooden-staff", isEquipped: true, quantity: 1 }],
        merchant: [{ itemTemplateId: "bronze-dagger", isEquipped: false, quantity: 1 }],
        blacksmith: [{ itemTemplateId: "bronze-dagger", isEquipped: false, quantity: 1 }],
        alchemist: [{ itemTemplateId: "wooden-staff", isEquipped: false, quantity: 1 }]
      };

      await db.transaction(async (tx) => {
        await tx.insert(campaigns).values({
          id: campaignId,
          name: body.name
        });

        await tx.insert(playerState).values({
          id: playerStateId,
          campaignId,
          name: body.playerName,
          classId: classRow[0].id,
          personality: body.personality,
          description: body.description,
          scenario: body.scenario,
          backstory: body.backstory,
          hpCurrent: stats.hpMax,
          hpMax: stats.hpMax,
          level: 1,
          xpCurrent: 0,
          xpToNextLevel: 100,
          strength: stats.strength,
          dexterity: stats.dexterity,
          constitution: stats.constitution,
          intelligence: stats.intelligence,
          wisdom: stats.wisdom,
          charisma: stats.charisma,
          currentLocationId: starterLocation[0].id,
          gold: 0
        });

        await tx.insert(sceneState).values({
          id: sceneStateId,
          campaignId,
          locationId: starterLocation[0].id,
          activeEnemiesJson: "[]",
          sceneDescription: "You arrive in Henesys Town.",
          inCombat: false
        });

        const classStarterItems = starterLoadout[classId] ?? [];
        const alwaysStarterItems = [
          { itemTemplateId: "healing-potion", isEquipped: false, quantity: 2 }
        ];

        const inventoryRows = [...classStarterItems, ...alwaysStarterItems].map((item) => ({
          id: crypto.randomUUID(),
          campaignId,
          itemTemplateId: item.itemTemplateId,
          quantity: item.quantity,
          isEquipped: item.isEquipped
        }));

        if (inventoryRows.length > 0) {
          await tx.insert(inventoryItems).values(inventoryRows);
        }
      });

      return reply.status(201).send({ id: campaignId });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to create campaign." });
    }
  });

  app.get("/campaigns", async (_, reply) => {
    try {
      const list = await db
        .select({
          id: campaigns.id,
          name: campaigns.name,
          createdAt: campaigns.createdAt
        })
        .from(campaigns)
        .orderBy(desc(campaigns.createdAt));

      return reply.status(200).send(list);
    } catch (error) {
      app.log.error(error);
      return reply.status(500).send({ error: "Failed to load campaigns." });
    }
  });

  app.get("/campaigns/:id", async (request, reply) => {
    const paramsResult = campaignIdParamSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({ error: paramsResult.error.flatten() });
    }

    const { id } = paramsResult.data;

    try {
      const [campaign] = await db
        .select()
        .from(campaigns)
        .where(eq(campaigns.id, id))
        .limit(1);

      if (!campaign) {
        return reply.status(404).send({ error: "Campaign not found." });
      }

      const [
        player,
        inventory,
        skills,
        quests,
        companions,
        companionTemplates,
        scene,
        turns
      ] = await Promise.all([
        db
          .select()
          .from(playerState)
          .where(eq(playerState.campaignId, id))
          .limit(1),
        db.select().from(inventoryItems).where(eq(inventoryItems.campaignId, id)),
        db.select().from(unlockedSkills).where(eq(unlockedSkills.campaignId, id)),
        db.select().from(questProgress).where(eq(questProgress.campaignId, id)),
        db
          .select({
            id: companionState.id,
            campaignId: companionState.campaignId,
            npcTemplateId: companionState.npcTemplateId,
            isActive: companionState.isActive,
            hpCurrent: companionState.hpCurrent,
            hpMax: companionState.hpMax,
            relationshipValue: companionState.relationshipValue,
            npcName: npcTemplates.name,
            npcPersonality: npcTemplates.personality,
            classId: npcTemplates.classId
          })
          .from(companionState)
          .innerJoin(npcTemplates, eq(companionState.npcTemplateId, npcTemplates.id))
          .where(eq(companionState.campaignId, id)),
        db
          .select({
            id: npcTemplates.id,
            name: npcTemplates.name,
            description: npcTemplates.description,
            personality: npcTemplates.personality,
            classId: npcTemplates.classId,
            hp: npcTemplates.hp,
            ac: npcTemplates.ac
          })
          .from(npcTemplates)
          .where(eq(npcTemplates.isCompanion, true)),
        db
          .select()
          .from(sceneState)
          .where(eq(sceneState.campaignId, id))
          .limit(1),
        db
          .select({
            id: turnHistory.id,
            turnNumber: turnHistory.turnNumber,
            playerInput: turnHistory.playerInput,
            narration: turnHistory.narration,
            resolvedResultJson: turnHistory.resolvedResultJson
          })
          .from(turnHistory)
          .where(eq(turnHistory.campaignId, id))
          .orderBy(turnHistory.turnNumber)
      ]);

      const [location] =
        scene[0] !== undefined
          ? await db
              .select({ id: locations.id, name: locations.name, isSafe: locations.isSafe })
              .from(locations)
              .where(eq(locations.id, scene[0].locationId))
              .limit(1)
          : [];

      const sceneWithLocation =
        scene[0] === undefined
          ? null
          : {
              ...scene[0],
              locationName: location?.name ?? scene[0].locationId,
              locationIsSafe: location?.isSafe ?? false
            };

      return reply.status(200).send({
        campaign,
        playerState: player[0] ?? null,
        inventoryItems: inventory,
        unlockedSkills: skills,
        questProgress: quests,
        companionState: companions,
        companionTemplates,
        sceneState: sceneWithLocation,
        turnHistory: turns
      });
    } catch (error) {
      request.log.error(error);
      return reply.status(500).send({ error: "Failed to load campaign state." });
    }
  });
};
