import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { db } from "../db/client.js";
import {
  campaignLocationUnlocks,
  campaignQuestStates,
  campaignQuestStepStates,
  campaigns,
  playerState,
  questObjectiveSteps,
  questRuns,
  questTemplates
} from "../db/schema.js";

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type DbClient = typeof db | DbTransaction;

type QuestStatus = "active" | "completed" | "failed" | "abandoned";
type StepStatus = "pending" | "active" | "completed" | "failed" | "skipped";

type TemplateQuestType =
  | "kill"
  | "delivery"
  | "escort"
  | "investigation"
  | "dungeon_clear"
  | "festival_escort"
  | "rift_response"
  | "travel"
  | "interaction"
  | "hybrid";

type ObjectiveStepType =
  | "kill"
  | "delivery"
  | "escort"
  | "investigate"
  | "dungeon_clear"
  | "travel"
  | "talk"
  | "collect"
  | "use_item"
  | "survive"
  | "rift_response";

type ResolutionQuestPatch = {
  id: string;
  status?: "active" | "completed" | "failed";
  progressJson?: string;
};

type JsonRecord = Record<string, unknown>;

function parseJsonRecord(value: string | null | undefined): JsonRecord {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as JsonRecord;
    }
    return {};
  } catch {
    return {};
  }
}

function parseCount(value: unknown): number {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.floor(parsed));
}

function inferStepTypeFromQuestType(questType: TemplateQuestType): ObjectiveStepType {
  if (questType === "kill") return "kill";
  if (questType === "delivery") return "delivery";
  if (questType === "escort") return "escort";
  if (questType === "investigation") return "investigate";
  if (questType === "dungeon_clear") return "dungeon_clear";
  if (questType === "festival_escort") return "escort";
  if (questType === "rift_response") return "rift_response";
  if (questType === "travel") return "travel";
  if (questType === "interaction") return "talk";
  return "survive";
}

function compatibilityProgressFromStep(args: {
  stepType: ObjectiveStepType;
  requiredCount: number;
  progressDataJson: string;
}): JsonRecord {
  const payload = parseJsonRecord(args.progressDataJson);

  if (args.stepType === "kill") {
    return {
      killed: parseCount(payload.killed ?? payload.progressCount ?? 0),
      required: args.requiredCount
    };
  }
  if (args.stepType === "delivery") {
    return {
      delivered: Boolean(payload.delivered ?? payload.completed ?? false)
    };
  }
  if (args.stepType === "escort") {
    return {
      escorted: Boolean(payload.escorted ?? payload.completed ?? false)
    };
  }

  return {
    completed: Boolean(payload.completed ?? false),
    progressCount: parseCount(payload.progressCount ?? 0),
    required: args.requiredCount
  };
}

function progressCountFromCompatibility(args: {
  stepType: ObjectiveStepType;
  progress: JsonRecord;
  requiredCount: number;
}): number {
  if (args.stepType === "kill") {
    return Math.min(parseCount(args.progress.killed ?? 0), args.requiredCount);
  }
  if (args.stepType === "delivery") {
    return args.progress.delivered ? 1 : 0;
  }
  if (args.stepType === "escort") {
    return args.progress.escorted ? 1 : 0;
  }
  return args.progress.completed ? args.requiredCount : parseCount(args.progress.progressCount ?? 0);
}

function objectiveFromStep(args: {
  stepType: ObjectiveStepType;
  requiredCount: number;
  targetMonsterTemplateId: string | null;
  targetNpcTemplateId: string | null;
  targetWorldLocationId: string | null;
  targetDungeonTemplateId: string | null;
  targetItemTemplateId: string | null;
  payloadJson: string;
}): JsonRecord {
  const payload = parseJsonRecord(args.payloadJson);
  const base: JsonRecord = {
    ...payload,
    required: args.requiredCount
  };

  if (args.targetMonsterTemplateId) base.enemyTemplateId = args.targetMonsterTemplateId;
  if (args.targetNpcTemplateId) base.targetNpcId = args.targetNpcTemplateId;
  if (args.targetWorldLocationId) base.destinationLocationId = args.targetWorldLocationId;
  if (args.targetDungeonTemplateId) base.targetDungeonTemplateId = args.targetDungeonTemplateId;
  if (args.targetItemTemplateId) base.itemId = args.targetItemTemplateId;

  return base;
}

async function ensureAtLeastOneStep(args: {
  database: DbClient;
  questTemplateId: string;
  questType: TemplateQuestType;
  objectiveJson: string;
}) {
  const existing = await args.database
    .select({ id: questObjectiveSteps.id })
    .from(questObjectiveSteps)
    .where(eq(questObjectiveSteps.questTemplateId, args.questTemplateId))
    .limit(1);
  if (existing.length > 0) return;

  const objective = parseJsonRecord(args.objectiveJson);
  const required = Math.max(1, parseCount(objective.required ?? 1));
  const id = `${args.questTemplateId}-step-1`;

  await args.database
    .insert(questObjectiveSteps)
    .values({
      id,
      questTemplateId: args.questTemplateId,
      stepIndex: 1,
      stepType: inferStepTypeFromQuestType(args.questType),
      targetMonsterTemplateId:
        typeof objective.enemyTemplateId === "string" ? objective.enemyTemplateId : null,
      targetNpcTemplateId:
        typeof objective.targetNpcId === "string"
          ? objective.targetNpcId
          : typeof objective.escortNpcId === "string"
            ? objective.escortNpcId
            : null,
      targetWorldLocationId:
        typeof objective.destinationLocationId === "string" ? objective.destinationLocationId : null,
      targetDungeonTemplateId:
        typeof objective.targetDungeonTemplateId === "string"
          ? objective.targetDungeonTemplateId
          : null,
      targetItemTemplateId: typeof objective.itemId === "string" ? objective.itemId : null,
      requiredCount: required,
      payloadJson: JSON.stringify(objective)
    })
    .onConflictDoNothing();
}

async function loadQuestStepRows(args: {
  database: DbClient;
  campaignId: string;
  questRunIds: string[];
}) {
  if (args.questRunIds.length === 0) return [];

  return args.database
    .select({
      campaignQuestStepStateId: campaignQuestStepStates.id,
      questRunId: campaignQuestStepStates.questRunId,
      status: campaignQuestStepStates.status,
      progressCount: campaignQuestStepStates.progressCount,
      progressDataJson: campaignQuestStepStates.progressDataJson,
      questObjectiveStepId: questObjectiveSteps.id,
      stepIndex: questObjectiveSteps.stepIndex,
      stepType: questObjectiveSteps.stepType,
      requiredCount: questObjectiveSteps.requiredCount,
      targetMonsterTemplateId: questObjectiveSteps.targetMonsterTemplateId,
      targetNpcTemplateId: questObjectiveSteps.targetNpcTemplateId,
      targetWorldLocationId: questObjectiveSteps.targetWorldLocationId,
      targetDungeonTemplateId: questObjectiveSteps.targetDungeonTemplateId,
      targetItemTemplateId: questObjectiveSteps.targetItemTemplateId,
      payloadJson: questObjectiveSteps.payloadJson
    })
    .from(campaignQuestStepStates)
    .innerJoin(
      questObjectiveSteps,
      eq(campaignQuestStepStates.questObjectiveStepId, questObjectiveSteps.id)
    )
    .where(
      and(
        eq(campaignQuestStepStates.campaignId, args.campaignId),
        inArray(campaignQuestStepStates.questRunId, args.questRunIds)
      )
    )
    .orderBy(asc(questObjectiveSteps.stepIndex));
}

function currentStepForRun(
  rows: Array<{
    status: StepStatus;
    stepIndex: number;
  }>
) {
  const active = rows.find((entry) => entry.status === "active");
  if (active) return active;

  const pending = rows.find((entry) => entry.status === "pending");
  if (pending) return pending;

  if (rows.length === 0) return null;
  return rows[rows.length - 1]!;
}

function statusForLegacy(status: QuestStatus): "active" | "completed" | "failed" {
  if (status === "completed") return "completed";
  if (status === "failed" || status === "abandoned") return "failed";
  return "active";
}

export async function listCampaignQuestRuns(database: DbClient, campaignId: string) {
  const questRows = await database
    .select({
      id: campaignQuestStates.id,
      campaignId: campaignQuestStates.campaignId,
      questRunId: campaignQuestStates.questRunId,
      questTemplateId: campaignQuestStates.questTemplateId,
      status: campaignQuestStates.status,
      currentStepIndex: campaignQuestStates.currentStepIndex,
      progressSummaryJson: campaignQuestStates.progressSummaryJson,
      rewardState: campaignQuestStates.rewardState,
      runIndex: questRuns.runIndex,
      acceptedAt: questRuns.acceptedAt,
      completedAt: questRuns.completedAt,
      createdAt: campaignQuestStates.createdAt,
      updatedAt: campaignQuestStates.updatedAt,
      template: {
        id: questTemplates.id,
        name: questTemplates.name,
        description: questTemplates.description,
        questType: questTemplates.questType,
        questKind: questTemplates.questKind,
        objectiveJson: questTemplates.objectiveJson,
        xpReward: questTemplates.xpReward,
        rewardMesos: questTemplates.rewardMesos,
        isRepeatable: questTemplates.isRepeatable
      }
    })
    .from(campaignQuestStates)
    .innerJoin(questRuns, eq(campaignQuestStates.questRunId, questRuns.id))
    .innerJoin(questTemplates, eq(campaignQuestStates.questTemplateId, questTemplates.id))
    .where(eq(campaignQuestStates.campaignId, campaignId))
    .orderBy(desc(questRuns.acceptedAt), desc(campaignQuestStates.createdAt));

  if (questRows.length === 0) return [];

  const stepRows = await loadQuestStepRows({
    database,
    campaignId,
    questRunIds: questRows.map((entry) => entry.questRunId)
  });

  const byRunId = new Map<
    string,
    Array<(typeof stepRows)[number]>
  >();
  for (const row of stepRows) {
    const bucket = byRunId.get(row.questRunId) ?? [];
    bucket.push(row);
    byRunId.set(row.questRunId, bucket);
  }

  return questRows.map((row) => {
    const runSteps = byRunId.get(row.questRunId) ?? [];
    const activeStep =
      runSteps.find((entry) => entry.status === "active") ??
      runSteps.find((entry) => entry.status === "pending") ??
      runSteps[runSteps.length - 1] ??
      null;

    const compatibilityProgress =
      activeStep == null
        ? parseJsonRecord(row.progressSummaryJson)
        : compatibilityProgressFromStep({
            stepType: activeStep.stepType,
            requiredCount: activeStep.requiredCount,
            progressDataJson: activeStep.progressDataJson
          });

    return {
      id: row.id,
      campaignId: row.campaignId,
      questRunId: row.questRunId,
      questTemplateId: row.questTemplateId,
      runIndex: row.runIndex,
      status: row.status,
      currentStepIndex: row.currentStepIndex,
      progressJson: JSON.stringify(compatibilityProgress),
      progressSummaryJson: row.progressSummaryJson,
      rewardState: row.rewardState,
      acceptedAt: row.acceptedAt,
      completedAt: row.completedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      activeStep:
        activeStep == null
          ? null
          : {
              id: activeStep.questObjectiveStepId,
              stepStateId: activeStep.campaignQuestStepStateId,
              stepIndex: activeStep.stepIndex,
              stepType: activeStep.stepType,
              requiredCount: activeStep.requiredCount,
              progressCount: activeStep.progressCount,
              status: activeStep.status,
              progressDataJson: activeStep.progressDataJson,
              targetMonsterTemplateId: activeStep.targetMonsterTemplateId,
              targetNpcTemplateId: activeStep.targetNpcTemplateId,
              targetWorldLocationId: activeStep.targetWorldLocationId,
              targetDungeonTemplateId: activeStep.targetDungeonTemplateId,
              targetItemTemplateId: activeStep.targetItemTemplateId,
              payloadJson: activeStep.payloadJson
            },
      template: row.template
    };
  });
}

export async function loadActiveQuestsForResolution(database: DbClient, campaignId: string) {
  const questRunsView = await listCampaignQuestRuns(database, campaignId);
  return questRunsView
    .filter((entry) => entry.status === "active")
    .map((entry) => {
      const step = entry.activeStep;
      const objective =
        step == null
          ? parseJsonRecord(entry.template.objectiveJson)
          : objectiveFromStep({
              stepType: step.stepType,
              requiredCount: step.requiredCount,
              targetMonsterTemplateId: step.targetMonsterTemplateId,
              targetNpcTemplateId: step.targetNpcTemplateId,
              targetWorldLocationId: step.targetWorldLocationId,
              targetDungeonTemplateId: step.targetDungeonTemplateId,
              targetItemTemplateId: step.targetItemTemplateId,
              payloadJson: step.payloadJson
            });

      const compatibilityProgress = parseJsonRecord(entry.progressJson);
      return {
        id: entry.id,
        questRunId: entry.questRunId,
        campaignId: entry.campaignId,
        questTemplateId: entry.questTemplateId,
        runIndex: entry.runIndex,
        status: statusForLegacy(entry.status),
        progressJson: JSON.stringify(compatibilityProgress),
        questType: entry.template.questType,
        objectiveJson: JSON.stringify(objective),
        xpReward: entry.template.xpReward,
        rewardMesos: entry.template.rewardMesos
      };
    });
}

export async function acceptQuestRun(args: {
  database: DbClient;
  campaignId: string;
  questTemplateId: string;
}) {
  return args.database.transaction(async (tx) => {
    const [campaign] = await tx
      .select({ id: campaigns.id })
      .from(campaigns)
      .where(eq(campaigns.id, args.campaignId))
      .limit(1);
    if (!campaign) {
      return { ok: false as const, code: "campaign_not_found" as const };
    }

    const [template] = await tx
      .select()
      .from(questTemplates)
      .where(eq(questTemplates.id, args.questTemplateId))
      .limit(1);
    if (!template) {
      return { ok: false as const, code: "template_not_found" as const };
    }

    await ensureAtLeastOneStep({
      database: tx,
      questTemplateId: template.id,
      questType: template.questType,
      objectiveJson: template.objectiveJson
    });

    const existingRuns = await tx
      .select({
        id: questRuns.id,
        runIndex: questRuns.runIndex,
        status: questRuns.status
      })
      .from(questRuns)
      .where(
        and(
          eq(questRuns.campaignId, args.campaignId),
          eq(questRuns.questTemplateId, args.questTemplateId)
        )
      )
      .orderBy(desc(questRuns.runIndex));

    if (!template.isRepeatable && existingRuns.length > 0) {
      return { ok: false as const, code: "non_repeatable_already_taken" as const };
    }
    if (existingRuns.some((entry) => entry.status === "active")) {
      return { ok: false as const, code: "already_active" as const };
    }

    const runIndex = (existingRuns[0]?.runIndex ?? 0) + 1;
    const runId = crypto.randomUUID();
    const questStateId = crypto.randomUUID();

    await tx.insert(questRuns).values({
      id: runId,
      campaignId: args.campaignId,
      questTemplateId: args.questTemplateId,
      runIndex,
      status: "active",
      source: "runtime"
    });

    const steps = await tx
      .select()
      .from(questObjectiveSteps)
      .where(eq(questObjectiveSteps.questTemplateId, args.questTemplateId))
      .orderBy(asc(questObjectiveSteps.stepIndex));

    const firstStepIndex = steps[0]?.stepIndex ?? 1;
    await tx.insert(campaignQuestStates).values({
      id: questStateId,
      campaignId: args.campaignId,
      questRunId: runId,
      questTemplateId: args.questTemplateId,
      status: "active",
      currentStepIndex: firstStepIndex,
      progressSummaryJson: "{}",
      rewardState: "pending"
    });

    const templateObjective = parseJsonRecord(template.objectiveJson);
    const questStepRows = steps.map((step, idx) => {
      const requiredCount = Math.max(1, step.requiredCount);
      const payload = parseJsonRecord(step.payloadJson);
      const seedPayload: JsonRecord = {
        ...payload
      };
      if (step.stepType === "kill") {
        seedPayload.killed = 0;
        seedPayload.required = requiredCount;
        if (typeof templateObjective.enemyTemplateId === "string") {
          seedPayload.enemyTemplateId ??= templateObjective.enemyTemplateId;
        }
      } else if (step.stepType === "delivery") {
        seedPayload.delivered = false;
      } else if (step.stepType === "escort") {
        seedPayload.escorted = false;
      } else {
        seedPayload.completed = false;
      }

      return {
        id: crypto.randomUUID(),
        campaignId: args.campaignId,
        questRunId: runId,
        questObjectiveStepId: step.id,
        status: idx === 0 ? ("active" as const) : ("pending" as const),
        progressCount: 0,
        progressDataJson: JSON.stringify(seedPayload)
      };
    });

    if (questStepRows.length > 0) {
      await tx.insert(campaignQuestStepStates).values(questStepRows);
    }

    const [created] = (await listCampaignQuestRuns(tx, args.campaignId))
      .filter((entry) => entry.id === questStateId);

    return {
      ok: true as const,
      row: created ?? null
    };
  });
}

export async function applyQuestResolutionPatches(args: {
  database: DbClient;
  campaignId: string;
  patches: ResolutionQuestPatch[];
}) {
  for (const patch of args.patches) {
    const [questState] = await args.database
      .select({
        id: campaignQuestStates.id,
        campaignId: campaignQuestStates.campaignId,
      questRunId: campaignQuestStates.questRunId,
      questTemplateId: campaignQuestStates.questTemplateId,
      status: campaignQuestStates.status,
      rewardUnlockLocationId: questTemplates.rewardUnlockLocationId
    })
    .from(campaignQuestStates)
    .innerJoin(questTemplates, eq(campaignQuestStates.questTemplateId, questTemplates.id))
    .where(
      and(eq(campaignQuestStates.campaignId, args.campaignId), eq(campaignQuestStates.id, patch.id))
    )
      .limit(1);
    if (!questState) continue;

    const [activeStep] = await args.database
      .select({
        id: campaignQuestStepStates.id,
        status: campaignQuestStepStates.status,
        questObjectiveStepId: campaignQuestStepStates.questObjectiveStepId,
        stepType: questObjectiveSteps.stepType,
        requiredCount: questObjectiveSteps.requiredCount
      })
      .from(campaignQuestStepStates)
      .innerJoin(
        questObjectiveSteps,
        eq(campaignQuestStepStates.questObjectiveStepId, questObjectiveSteps.id)
      )
      .where(
        and(
          eq(campaignQuestStepStates.campaignId, args.campaignId),
          eq(campaignQuestStepStates.questRunId, questState.questRunId),
          eq(campaignQuestStepStates.status, "active")
        )
      )
      .orderBy(asc(questObjectiveSteps.stepIndex))
      .limit(1);

    const nextStatus = patch.status ?? statusForLegacy(questState.status);
    const nextProgressJson = patch.progressJson ?? "{}";
    const nextProgress = parseJsonRecord(nextProgressJson);

    if (activeStep) {
      const progressCount = progressCountFromCompatibility({
        stepType: activeStep.stepType,
        progress: nextProgress,
        requiredCount: Math.max(1, activeStep.requiredCount)
      });
      await args.database
        .update(campaignQuestStepStates)
        .set({
          status:
            nextStatus === "completed"
              ? "completed"
              : nextStatus === "failed"
                ? "failed"
                : ("active" as StepStatus),
          progressCount,
          progressDataJson: nextProgressJson,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(campaignQuestStepStates.id, activeStep.id));
    }

    const nextRunStatus: QuestStatus =
      nextStatus === "completed" ? "completed" : nextStatus === "failed" ? "failed" : "active";
    await args.database
      .update(campaignQuestStates)
      .set({
        status: nextRunStatus,
        progressSummaryJson: nextProgressJson,
        rewardState: nextStatus === "completed" ? "claimed" : "pending",
        updatedAt: sql`CURRENT_TIMESTAMP`
      })
      .where(eq(campaignQuestStates.id, questState.id));

    await args.database
      .update(questRuns)
      .set({
        status: nextRunStatus,
        completedAt: nextStatus === "completed" ? sql`CURRENT_TIMESTAMP` : null,
        failedAt: nextStatus === "failed" ? sql`CURRENT_TIMESTAMP` : null,
        updatedAt: sql`CURRENT_TIMESTAMP`
      })
      .where(eq(questRuns.id, questState.questRunId));

    if (nextStatus === "completed" && questState.rewardUnlockLocationId) {
      await args.database
        .insert(campaignLocationUnlocks)
        .values({
          id: crypto.randomUUID(),
          campaignId: questState.campaignId,
          worldLocationId: questState.rewardUnlockLocationId,
          unlockStatus: "unlocked",
          discoveredAt: sql`CURRENT_TIMESTAMP`,
          unlockedAt: sql`CURRENT_TIMESTAMP`,
          source: `quest:${questState.questTemplateId}`,
          notes: "Unlocked from quest completion reward."
        })
        .onConflictDoUpdate({
          target: [campaignLocationUnlocks.campaignId, campaignLocationUnlocks.worldLocationId],
          set: {
            unlockStatus: "unlocked",
            unlockedAt: sql`CURRENT_TIMESTAMP`,
            source: `quest:${questState.questTemplateId}`,
            notes: "Unlocked from quest completion reward.",
            updatedAt: sql`CURRENT_TIMESTAMP`
          }
        });
    }

  }
}

export async function completeQuestRunByStateId(args: {
  database: DbClient;
  campaignId: string;
  questStateId: string;
}) {
  const [row] = await args.database
    .select({
      id: campaignQuestStates.id,
      campaignId: campaignQuestStates.campaignId,
      questRunId: campaignQuestStates.questRunId,
      questTemplateId: campaignQuestStates.questTemplateId,
      rewardState: campaignQuestStates.rewardState,
      templateQuestType: questTemplates.questType,
      xpReward: questTemplates.xpReward,
      rewardMesos: questTemplates.rewardMesos
    })
    .from(campaignQuestStates)
    .innerJoin(questTemplates, eq(campaignQuestStates.questTemplateId, questTemplates.id))
    .where(
      and(
        eq(campaignQuestStates.campaignId, args.campaignId),
        eq(campaignQuestStates.id, args.questStateId)
      )
    )
    .limit(1);
  if (!row) return null;

  const [step] = await args.database
    .select({
      id: campaignQuestStepStates.id,
      stepType: questObjectiveSteps.stepType,
      requiredCount: questObjectiveSteps.requiredCount
    })
    .from(campaignQuestStepStates)
    .innerJoin(
      questObjectiveSteps,
      eq(campaignQuestStepStates.questObjectiveStepId, questObjectiveSteps.id)
    )
    .where(
      and(
        eq(campaignQuestStepStates.campaignId, args.campaignId),
        eq(campaignQuestStepStates.questRunId, row.questRunId),
        eq(campaignQuestStepStates.status, "active")
      )
    )
    .orderBy(asc(questObjectiveSteps.stepIndex))
    .limit(1);

  const finalProgress =
    row.templateQuestType === "kill"
      ? JSON.stringify({ killed: 1, required: 1 })
      : row.templateQuestType === "delivery"
        ? JSON.stringify({ delivered: true })
        : row.templateQuestType === "escort"
          ? JSON.stringify({ escorted: true })
          : JSON.stringify({ completed: true });

  await applyQuestResolutionPatches({
    database: args.database,
    campaignId: args.campaignId,
    patches: [
      {
        id: row.id,
        status: "completed",
        progressJson: finalProgress
      }
    ]
  });

  if ((row.rewardMesos ?? 0) > 0 || (row.xpReward ?? 0) > 0) {
    await args.database
      .update(playerState)
      .set({
        mesos: sql`${playerState.mesos} + ${Math.max(0, row.rewardMesos ?? 0)}`,
        xpCurrent: sql`${playerState.xpCurrent} + ${Math.max(0, row.xpReward ?? 0)}`
      })
      .where(eq(playerState.campaignId, args.campaignId));
  }

  if (step) {
    await args.database
      .update(campaignQuestStepStates)
      .set({
        status: "completed",
        progressCount: Math.max(1, step.requiredCount),
        progressDataJson: finalProgress,
        updatedAt: sql`CURRENT_TIMESTAMP`
      })
      .where(eq(campaignQuestStepStates.id, step.id));
  }

  return {
    id: row.id,
    questTemplateId: row.questTemplateId
  };
}
