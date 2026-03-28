import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PlayerIntent } from "@ellinia/shared";
import { CollapsibleSection } from "./CollapsibleSection";
import { CraftingModal } from "./CraftingModal";
import {
  activateCompanion,
  deactivateCompanion,
  getCraftingRecipes,
  getCampaignState,
  getClasses,
  getItemTemplates,
  getQuestTemplates,
  getSkillTemplates,
  postTurnStream,
  talkToCompanion,
  type TurnPartialStreamResult,
  uploadCompanionPortrait,
  uploadPortrait
} from "./api";
import { useGameStore } from "./gameStore";
import { isAbortError, useStream } from "../hooks/useStream";

const itemTypeIcons: Record<string, string> = {
  weapon: "https://game-icons.net/1x1/lorc/broadsword.svg",
  armor: "https://game-icons.net/1x1/lorc/leather-armor.svg",
  consumable: "https://game-icons.net/1x1/lorc/potion-ball.svg",
  material: "https://game-icons.net/1x1/lorc/minerals.svg"
};

function iconForItemType(itemType: string) {
  return itemTypeIcons[itemType] ?? itemTypeIcons.material;
}

function ProgressBar({
  value,
  max,
  trackColor,
  fillColor,
  glow
}: {
  value: number;
  max: number;
  trackColor: string;
  fillColor: string;
  glow?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      className="w-full overflow-hidden rounded-full"
      style={{ backgroundColor: trackColor, height: 10, borderRadius: 9999 }}
    >
      <div
        className="h-full rounded-full transition-all"
        style={{
          width: `${pct}%`,
          background: `linear-gradient(90deg, rgba(255,255,255,0.18) 0%, ${fillColor} 14%, ${fillColor} 100%)`,
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.18), ${glow ?? "none"}`
        }}
      />
    </div>
  );
}

function hpPalette(current: number, max: number) {
  const pct = max > 0 ? (current / max) * 100 : 0;
  if (pct > 60) {
    return { track: "#0D0F14", fill: "#22C55E", glow: "0 0 8px rgba(34,197,94,0.4)" };
  }
  if (pct >= 30) {
    return { track: "#0D0F14", fill: "#F59E0B", glow: "0 0 8px rgba(245,158,11,0.4)" };
  }
  return { track: "#0D0F14", fill: "#EF4444", glow: "0 0 8px rgba(239,68,68,0.4)" };
}

type ActiveEnemy = {
  instanceId: string;
  name: string;
  hp_current: number;
  hp_max: number;
};

export function HudPanel() {
  const stream = useStream();
  const queryClient = useQueryClient();
  const campaignId = useGameStore((state) => state.campaignId);
  const campaignState = useGameStore((state) => state.campaignState);
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);
  const addStoryEntry = useGameStore((state) => state.addStoryEntry);
  const setGameOver = useGameStore((state) => state.setGameOver);
  const controlsDisabled = useGameStore((state) => state.controlsDisabled);
  const isTurnProcessing = useGameStore((state) => state.isTurnProcessing);
  const setTurnProcessing = useGameStore((state) => state.setTurnProcessing);
  const startStreamingTurn = useGameStore((state) => state.startStreamingTurn);
  const setStreamingAssistantIdentity = useGameStore((state) => state.setStreamingAssistantIdentity);
  const appendStreamingNarrationToken = useGameStore((state) => state.appendStreamingNarrationToken);
  const completeStreamingTurn = useGameStore((state) => state.completeStreamingTurn);
  const discardStreamingTurn = useGameStore((state) => state.discardStreamingTurn);
  const setActiveStreamCancel = useGameStore((state) => state.setActiveStreamCancel);
  const sections = useGameStore((state) => state.sections);
  const toggleSection = useGameStore((state) => state.toggleSection);
  const [showVictory, setShowVictory] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [craftingOpen, setCraftingOpen] = useState(false);
  const [companionManagerOpen, setCompanionManagerOpen] = useState(false);
  const [streamWarning, setStreamWarning] = useState<string | null>(null);
  const [selectedInventoryId, setSelectedInventoryId] = useState<string | null>(null);
  const playerPortraitInputRef = useRef<HTMLInputElement>(null);
  const companionPortraitRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: getClasses
  });
  const questTemplatesQuery = useQuery({
    queryKey: ["quest-templates"],
    queryFn: getQuestTemplates
  });
  const itemTemplatesQuery = useQuery({
    queryKey: ["item-templates"],
    queryFn: getItemTemplates
  });
  const skillTemplatesQuery = useQuery({
    queryKey: ["skill-templates"],
    queryFn: getSkillTemplates
  });

  const player = campaignState?.playerState;
  const isCraftingClass = player?.classId === "blacksmith" || player?.classId === "alchemist";
  const craftingRecipesQuery = useQuery({
    queryKey: ["crafting-recipes", campaignId],
    queryFn: () => getCraftingRecipes(campaignId!),
    enabled: Boolean(campaignId && isCraftingClass)
  });
  const scene = campaignState?.sceneState;
  const classTemplate = classesQuery.data?.find((entry) => entry.id === player?.classId);
  const className = classTemplate?.name ?? player?.classId ?? "Unknown";
  const portraitUrl = campaignState?.playerState?.portraitPath
    ? `http://localhost:3001${campaignState.playerState.portraitPath}`
    : `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(className)}&backgroundColor=0B0D12`;
  const hpCurrent = player?.hpCurrent ?? 0;
  const hpMax = player?.hpMax ?? 1;
  const isFallen = hpCurrent <= 0;
  const playerHpPalette = hpPalette(hpCurrent, hpMax);
  const location =
    (scene as { locationName?: string } | undefined)?.locationName ??
    scene?.locationId ??
    player?.currentLocationId ??
    "Unknown";
  const level = player?.level ?? 0;
  const xpCurrent = player?.xpCurrent ?? 0;
  const xpToNextLevel = player?.xpToNextLevel ?? 1;
  const mesos = player?.mesos ?? 0;

  const itemTemplateMap = new Map(
    (itemTemplatesQuery.data ?? []).map((template) => [template.id, template])
  );
  const inventoryRows = (campaignState?.inventoryItems ?? []).map((row) => ({
    ...row,
    template: itemTemplateMap.get(row.itemTemplateId)
  }));
  const equippedWeapon =
    inventoryRows.find(
      (row) => row.isEquipped && row.template?.itemType === "weapon"
    )?.template ?? null;
  const equippedArmor =
    inventoryRows.find(
      (row) => row.isEquipped && row.template?.itemType === "armor"
    )?.template ?? null;
  const currentAc = (classTemplate?.baseAc ?? 0) + (equippedArmor?.acBonus ?? 0);
  const selectedInventoryTemplate =
    inventoryRows.find((row) => row.id === selectedInventoryId)?.template ?? null;

  const activeQuestRows = (campaignState?.questRuns ?? campaignState?.questProgress ?? []).filter(
    (quest) => quest.status === "active"
  );
  const isInHenesysTown = scene?.locationId === "henesys-town";
  const craftingRecipes = (craftingRecipesQuery.data ?? []).filter(
    (recipe) => recipe.requiredClassId === player?.classId
  );
  const questTemplateMap = new Map(
    (questTemplatesQuery.data ?? []).map((template) => [template.id, template])
  );

  const skillTemplateMap = new Map(
    (skillTemplatesQuery.data ?? []).map((template) => [template.id, template])
  );
  const unlockedSkillRows = (campaignState?.unlockedSkills ?? []).map((skill) => ({
    ...skill,
    template: skillTemplateMap.get(skill.skillTemplateId)
  }));
  const classNameById = new Map((classesQuery.data ?? []).map((entry) => [entry.id, entry.name]));
  const companionStateByTemplate = new Map(
    (campaignState?.companionStates ?? campaignState?.companionState ?? []).map((row) => [
      row.npcTemplateId,
      row
    ])
  );
  const companionRows = (campaignState?.companionTemplates ?? []).map((template) => {
    const stateRow = companionStateByTemplate.get(template.id);
    const hpCurrent = stateRow?.hpCurrent ?? template.hp;
    const isDead = Boolean(stateRow && hpCurrent <= 0);
    const isActive = Boolean(stateRow?.isActive && !isDead);
    return {
      template,
      stateRow: stateRow ?? null,
      className: classNameById.get(template.classId) ?? template.classId,
      hpCurrent,
      hpMax: stateRow?.hpMax ?? template.hp,
      relationshipValue: stateRow?.relationshipValue ?? 0,
      isActive,
      isDead
    };
  });
  const activeCompanionRows = companionRows.filter((row) => row.isActive);
  const activeCompanionCount = activeCompanionRows.length;
  const healingPotionQty =
    inventoryRows.find((row) => row.itemTemplateId === "healing-potion")?.quantity ?? 0;

  const activeEnemies = useMemo(() => {
    if (!scene?.activeEnemiesJson) return [] as ActiveEnemy[];
    try {
      const parsed = JSON.parse(scene.activeEnemiesJson) as ActiveEnemy[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [scene?.activeEnemiesJson]);
  const previousInCombat = useRef<boolean>(Boolean(scene?.inCombat));

  useEffect(() => {
    const wasInCombat = previousInCombat.current;
    const isInCombat = Boolean(scene?.inCombat);

    if (wasInCombat && !isInCombat) {
      setShowVictory(true);
      const timeout = setTimeout(() => setShowVictory(false), 3000);
      previousInCombat.current = isInCombat;
      return () => clearTimeout(timeout);
    }

    if (isInCombat) {
      setShowVictory(false);
    }

    previousInCombat.current = isInCombat;
    return;
  }, [scene?.inCombat]);

  type StreamedTurnMutationResult = Awaited<ReturnType<typeof postTurnStream>> | { aborted: true };
  type CompletedTurnResult = Exclude<
    StreamedTurnMutationResult,
    { aborted: true } | TurnPartialStreamResult
  >;

  const actionMutation = useMutation({
    mutationFn: async (intent: PlayerIntent): Promise<StreamedTurnMutationResult> => {
      if (!campaignId) throw new Error("No campaign loaded.");
      startStreamingTurn(intent.rawText ?? `Action: ${intent.actionType}`);
      setActiveStreamCancel(stream.cancel);
      try {
        return await stream.run((signal) =>
          postTurnStream(campaignId, intent, {
            signal,
            onReady: (payload) => {
              setStreamingAssistantIdentity(payload.replyRole ?? "narrator", payload.replySpeakerId ?? null);
            },
            onToken: (token) => {
              appendStreamingNarrationToken(token);
            }
          })
        );
      } catch (error) {
        if (isAbortError(error)) {
          return { aborted: true };
        }
        discardStreamingTurn();
        throw error;
      } finally {
        setActiveStreamCancel(null);
      }
    },
    onMutate: async () => {
      setStreamWarning(null);
      setTurnProcessing(true);
    },
    onSuccess: async (data) => {
      if ("aborted" in data && data.aborted) {
        completeStreamingTurn();
        if (campaignId) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          await refreshCampaignState();
        }
        return;
      }

      if ("partial" in data && data.partial) {
        const partialData = data as TurnPartialStreamResult;
        completeStreamingTurn({
          narration: partialData.narration,
          role: partialData.replyRole ?? "narrator",
          speakerId: partialData.replySpeakerId ?? null
        });
        setStreamWarning(partialData.warning);
        await refreshCampaignState();
        return;
      }

      const turnData = data as CompletedTurnResult;

      if (turnData.narration.trim().length > 0 || turnData.rejectionReason === "death") {
        completeStreamingTurn({
          narration: turnData.narration,
          role: "replyRole" in turnData ? turnData.replyRole ?? "narrator" : "narrator",
          speakerId: "replySpeakerId" in turnData ? turnData.replySpeakerId ?? null : null
        });
      } else {
        discardStreamingTurn();
      }

      if (turnData.rejectionReason === "death") {
        setGameOver(true);
      }
      await refreshCampaignState();
    },
    onError: () => {
      setStreamWarning(null);
      discardStreamingTurn();
    },
    onSettled: () => {
      setTurnProcessing(false);
      setActiveStreamCancel(null);
    }
  });

  const refreshCampaignState = async () => {
    if (!campaignId) return;
    await queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] });
    const refreshedState = await queryClient.fetchQuery({
      queryKey: ["campaign", campaignId],
      queryFn: () => getCampaignState(campaignId)
    });
    updateCampaignState(refreshedState);
  };

  const companionMutation = useMutation({
    mutationFn: async (args: { mode: "activate" | "deactivate"; npcId: string }) => {
      if (!campaignId) throw new Error("No campaign loaded.");
      if (args.mode === "activate") {
        return activateCompanion(campaignId, args.npcId);
      }
      return deactivateCompanion(campaignId, args.npcId);
    },
    onMutate: async () => {
      setTurnProcessing(true);
    },
    onSuccess: async () => {
      await refreshCampaignState();
    },
    onSettled: () => {
      setTurnProcessing(false);
    }
  });

  const talkMutation = useMutation({
    mutationFn: async (npcId: string) => {
      if (!campaignId) throw new Error("No campaign loaded.");
      return talkToCompanion(campaignId, npcId);
    },
    onMutate: async () => {
      setTurnProcessing(true);
    },
    onSuccess: async (data, npcId) => {
      const companionName =
        companionRows.find((row) => row.template.id === npcId)?.template.name ?? "Companion";
      addStoryEntry(`Talk to ${companionName}`, data.narration, data.resolvedResult, {
        role: data.replyRole ?? "char",
        speakerId: data.replySpeakerId ?? npcId
      });
      await refreshCampaignState();
    },
    onSettled: () => {
      setTurnProcessing(false);
    }
  });

  const triggerIntent = (intent: PlayerIntent) => {
    if (controlsDisabled || isTurnProcessing) return;
    actionMutation.mutate({
      ...intent,
      inputMode: intent.inputMode ?? "act"
    });
  };

  return (
    <aside className="w-full overflow-y-auto border-l-0 border-[#2A3140] bg-[#0B0D12] p-4 lg:border-l">
      {scene?.inCombat ? (
        <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/30 p-3">
          <p className="mb-2 text-xs uppercase tracking-[0.2em] text-rose-300">Active Combat</p>
          <div className="space-y-2">
            {activeEnemies.map((enemy) => (
              <div key={enemy.instanceId}>
                <div className="mb-1 flex items-center justify-between text-sm text-rose-100">
                  <span>{enemy.name}</span>
                  <span className="text-xs text-rose-300">
                    {enemy.hp_current} / {enemy.hp_max}
                  </span>
                </div>
                <ProgressBar
                  value={enemy.hp_current}
                  max={enemy.hp_max}
                  trackColor={hpPalette(enemy.hp_current, enemy.hp_max).track}
                  fillColor={hpPalette(enemy.hp_current, enemy.hp_max).fill}
                  glow={hpPalette(enemy.hp_current, enemy.hp_max).glow}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {showVictory ? (
        <div className="mb-3 rounded-lg border border-emerald-700/60 bg-emerald-950/30 p-3 text-sm text-emerald-200">
          Victory
        </div>
      ) : null}
      {streamWarning ? (
        <div className="mb-3 rounded-lg border border-[#5A4A2A] bg-[#2B2112] p-3 text-sm text-[#E3C98B]">
          {streamWarning}
        </div>
      ) : null}

      <div className="mb-4 flex flex-col items-center rounded-lg border border-[#2A3140] bg-[#0B0D12] p-3">
        <div
          className="group relative mb-2 cursor-pointer"
          style={{ width: 64, height: 64 }}
          onClick={() => playerPortraitInputRef.current?.click()}
        >
          <img
            src={portraitUrl}
            alt={className}
            style={{
              width: 64,
              height: 64,
              borderRadius: 9999,
              border: "1px solid #5A4A2A",
              objectFit: "cover"
            }}
          />
          <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition group-hover:opacity-100">
            <span className="text-xs text-white">Change</span>
          </div>
        </div>
        <input
          ref={playerPortraitInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file || !campaignId) return;
            await uploadPortrait(campaignId, file);
            await refreshCampaignState();
            e.target.value = "";
          }}
        />
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-2xl font-semibold leading-tight text-[#F2EEE6]">
            {player?.name ?? "Unknown"}
          </h2>
          {isFallen ? (
            <span className="rounded border border-rose-700 bg-rose-950/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-300">
              FALLEN
            </span>
          ) : null}
        </div>
        <p className="mb-4 text-center text-sm text-[#E3C98B]">{className}</p>

        <div className="mb-3 w-full">
          <div className="mb-1 flex items-center justify-between text-xs uppercase tracking-wide text-[#8E877B]">
            <span>HP</span>
            <span className="text-[#C8C0B2]">
              {hpCurrent} / {hpMax}
            </span>
          </div>
          <ProgressBar
            value={isFallen ? 0 : hpCurrent}
            max={hpMax}
            trackColor={playerHpPalette.track}
            fillColor={isFallen ? "#8F232B" : playerHpPalette.fill}
            glow={playerHpPalette.glow}
          />
        </div>

        <div className="mb-4 flex w-full items-center justify-between">
          <p className="text-sm text-[#C8C0B2]">{location}</p>
          <div className="flex items-center gap-2">
            <span className="rounded border border-[#5A4A2A] px-2 py-0.5 text-xs font-semibold text-[#E3C98B]">
              {mesos} Mesos
            </span>
            <span className="rounded border border-[#E3C98B] px-2 py-0.5 text-xs font-semibold text-[#E3C98B]">
              AC {currentAc}
            </span>
          </div>
        </div>

        <div className="w-full">
          <div className="mb-1 flex items-center justify-between text-xs uppercase tracking-wide text-[#8E877B]">
            <span>LEVEL {level}</span>
            <span className="text-[#C8C0B2]">
              {xpCurrent} / {xpToNextLevel}
            </span>
          </div>
          <ProgressBar
            value={xpCurrent}
            max={xpToNextLevel}
            trackColor="#0D0F14"
            fillColor="#E3C98B"
            glow="0 0 8px rgba(227,201,139,0.3)"
          />
        </div>
      </div>

      <div className="space-y-4">
        <CollapsibleSection
          title="Skills"
          isOpen={sections.skills}
          onToggle={() => toggleSection("skills")}
        >
          {unlockedSkillRows.length > 0 ? (
            <div className="space-y-2 text-sm text-slate-300">
              {unlockedSkillRows.map((skill) => {
                const isReady = skill.cooldownRemaining <= 0;
                const template = skill.template;
                const needsTarget =
                  template?.effectType === "damage" || template?.effectType === "debuff";
                const targetId = needsTarget ? activeEnemies[0]?.instanceId ?? null : null;

                return (
                  <div key={skill.id} className="rounded border border-slate-800 bg-slate-950/70 p-2">
                    <p className="font-medium text-slate-200">
                      {template?.name ?? skill.skillTemplateId}
                    </p>
                    <p className="text-xs text-slate-400">
                      {template?.description ?? "No description."}
                    </p>
                    <div className="mt-2 flex items-center justify-between">
                      <p className="text-xs text-slate-500">
                        {isReady ? "Ready" : `${skill.cooldownRemaining} rounds remaining`}
                      </p>
                      <button
                        type="button"
                        disabled={controlsDisabled || isTurnProcessing || !isReady}
                        onClick={() =>
                          triggerIntent({
                            source: "button",
                            actionType: "use-skill",
                            targetId,
                            itemId: skill.skillTemplateId,
                            rawText: `Use ${template?.name ?? skill.skillTemplateId}`
                          })
                        }
                        className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-200 disabled:opacity-50"
                      >
                        Use
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-4 text-center">
              <div className="mb-1 text-2xl text-[#8E877B]">✦</div>
              <p className="italic text-[#8E877B]">No skills unlocked yet</p>
            </div>
          )}
        </CollapsibleSection>

        {isCraftingClass ? (
          <CollapsibleSection
            title="Crafting"
            isOpen={sections.crafting}
            onToggle={() => toggleSection("crafting")}
          >
            <button
              type="button"
              onClick={() => setCraftingOpen(true)}
              disabled={controlsDisabled || isTurnProcessing || !isInHenesysTown}
              className="ell-btn-primary w-full px-3 py-2 text-sm font-semibold disabled:opacity-60"
            >
              {isInHenesysTown ? "Open Crafting Station" : "No station nearby"}
            </button>
          </CollapsibleSection>
        ) : null}

        <CollapsibleSection
          title="Inventory"
          isOpen={sections.inventory}
          onToggle={() => toggleSection("inventory")}
        >
          <div className="mb-2 rounded border border-[#2A3140] bg-[#141820] p-2 text-xs text-[#C8C0B2]">
            <p className="flex items-center gap-1">
              <img
                src={iconForItemType("weapon")}
                alt="weapon"
                style={{ width: 16, height: 16, marginRight: 6, opacity: 0.7, filter: "invert(1)" }}
              />
              Weapon: {equippedWeapon?.name ?? "None"}
            </p>
            <p className="flex items-center gap-1">
              <img
                src={iconForItemType("armor")}
                alt="armor"
                style={{ width: 16, height: 16, marginRight: 6, opacity: 0.7, filter: "invert(1)" }}
              />
              Armor: {equippedArmor?.name ?? "None"}
            </p>
            <p>Current AC: {currentAc}</p>
          </div>
          <button
            type="button"
            onClick={() => setInventoryOpen(true)}
            disabled={controlsDisabled || isTurnProcessing}
            className="ell-btn-primary w-full px-3 py-2 text-sm font-semibold"
          >
            Open Inventory
          </button>
        </CollapsibleSection>

        <CollapsibleSection
          title="Quests"
          isOpen={sections.quests}
          onToggle={() => toggleSection("quests")}
        >
          {activeQuestRows.length > 0 ? (
            <div className="space-y-2 text-sm text-slate-300">
              {activeQuestRows.map((quest) => {
                const template = questTemplateMap.get(quest.questTemplateId);
                const progress = (() => {
                  try {
                    return JSON.parse(quest.progressJson) as {
                      killed?: number;
                      required?: number;
                      delivered?: boolean;
                      escorted?: boolean;
                    };
                  } catch {
                    return {};
                  }
                })();

                const progressText =
                  template?.questType === "kill"
                    ? `${progress.killed ?? 0} / ${progress.required ?? 0}`
                    : template?.questType === "delivery"
                      ? progress.delivered
                        ? "Delivered"
                        : "Pending"
                      : progress.escorted
                        ? "Escorted"
                        : "Pending";

                return (
                  <div key={quest.id} className="rounded border border-slate-800 bg-slate-950/70 p-2">
                    <p className="font-medium text-slate-200">
                      {template?.name ?? quest.questTemplateId}
                    </p>
                    <p className="text-xs text-slate-400">{progressText}</p>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-4 text-center">
              <div className="mb-1 text-2xl text-[#8E877B]">📜</div>
              <p className="italic text-[#8E877B]">No active quests. Visit Grand Hall in Henesys Market.</p>
            </div>
          )}
        </CollapsibleSection>

        <CollapsibleSection
          title="Companions"
          isOpen={sections.companions}
          onToggle={() => toggleSection("companions")}
        >
          <button
            type="button"
            onClick={() => setCompanionManagerOpen(true)}
            disabled={controlsDisabled || isTurnProcessing}
            className="ell-btn-secondary mb-3 w-full px-3 py-2 text-sm font-semibold disabled:opacity-60"
          >
            Companion Management
          </button>
          {activeCompanionRows.length > 0 ? (
            <div className="space-y-2">
              {activeCompanionRows.map((companion) => {
                const palette = hpPalette(companion.hpCurrent, companion.hpMax);
                const companionPortraitUrl = companion.stateRow?.portraitPath
                  ? `http://localhost:3001${companion.stateRow.portraitPath}`
                  : `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(companion.template.name)}&backgroundColor=141820`;
                return (
                  <article
                    key={companion.template.id}
                    className="rounded-lg border border-[#5A4A2A] bg-[#141820] p-3"
                  >
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <div
                          className="group relative cursor-pointer"
                          style={{ width: 36, height: 36, flexShrink: 0 }}
                          onClick={() =>
                            companionPortraitRefs.current[companion.template.id]?.click()
                          }
                        >
                          <img
                            src={companionPortraitUrl}
                            alt={companion.template.name}
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 9999,
                              border: "1px solid #5A4A2A",
                              objectFit: "cover"
                            }}
                          />
                          <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition group-hover:opacity-100">
                            <span style={{ fontSize: 8 }} className="text-white">
                              Change
                            </span>
                          </div>
                        </div>
                        <input
                          ref={(el) => {
                            companionPortraitRefs.current[companion.template.id] = el;
                          }}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file || !campaignId) return;
                            await uploadCompanionPortrait(campaignId, companion.template.id, file);
                            await refreshCampaignState();
                            e.target.value = "";
                          }}
                        />
                        <div>
                        <p className="text-sm font-semibold text-[#F2EEE6]">{companion.template.name}</p>
                        <p className="text-xs text-[#E3C98B]">{companion.className}</p>
                        </div>
                      </div>
                      {companion.relationshipValue > 0 ? (
                        <p className="text-xs text-[#C9B27A]">
                          {"\u2665"} {companion.relationshipValue}
                        </p>
                      ) : null}
                    </div>
                    <div className="mb-2">
                      <div className="mb-1 flex items-center justify-between text-[11px] uppercase tracking-wide text-[#8E877B]">
                        <span>HP</span>
                        <span>
                          {companion.hpCurrent} / {companion.hpMax}
                        </span>
                      </div>
                      <ProgressBar
                        value={companion.hpCurrent}
                        max={companion.hpMax}
                        trackColor={palette.track}
                        fillColor={palette.fill}
                        glow={palette.glow}
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={controlsDisabled || isTurnProcessing}
                        onClick={() => talkMutation.mutate(companion.template.id)}
                        className="ell-btn-secondary flex-1 px-2 py-1 text-xs font-semibold disabled:opacity-60"
                      >
                        Talk
                      </button>
                      {healingPotionQty > 0 ? (
                        <button
                          type="button"
                          disabled={controlsDisabled || isTurnProcessing}
                          onClick={() =>
                            triggerIntent({
                              source: "button",
                              actionType: "use-item",
                              targetId: companion.stateRow?.id ?? companion.template.id,
                              itemId: "healing-potion",
                              rawText: `Give Healing Potion to ${companion.template.name}`
                            })
                          }
                          className="ell-btn-primary flex-1 px-2 py-1 text-xs font-semibold disabled:opacity-60"
                        >
                          Give Potion
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="py-4 text-center">
              <div className="mb-1 text-2xl text-[#8E877B]">??</div>
              <p className="mb-1 text-sm text-[#C8C0B2]">Companions</p>
              <p className="italic text-[#8E877B]">No companions. You walk alone.</p>
            </div>
          )}
        </CollapsibleSection>
      </div>
      <CraftingModal
        open={craftingOpen}
        onClose={() => setCraftingOpen(false)}
        recipes={craftingRecipes}
        inventoryRows={inventoryRows}
        playerClass={player?.classId ?? ""}
        onCraft={(recipeId, recipeName) =>
          triggerIntent({
            source: "button",
            actionType: "craft",
            targetId: null,
            itemId: recipeId,
            rawText: `Craft ${recipeName}`
          })
        }
        controlsDisabled={controlsDisabled}
        isTurnProcessing={isTurnProcessing}
      />
      {inventoryOpen ? (
        <>
          <div
            onClick={() => setInventoryOpen(false)}
            className="fixed inset-0 z-40 bg-black/70 supports-[backdrop-filter:blur(0px)]:bg-black/55 supports-[backdrop-filter:blur(0px)]:backdrop-blur-[2px]"
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center px-6 pb-24 pt-8">
            <div className="w-full max-w-[1100px] rounded-[28px] border border-[#5A4A2A] bg-[#11141B]/98 p-5 shadow-[0_30px_80px_rgba(0,0,0,0.55)]">
              <div className="mb-4 flex items-center justify-between border-b border-[#2A3140] pb-4">
                <h2 className="ell-title text-xl">Inventory</h2>
                <button
                  type="button"
                  onClick={() => setInventoryOpen(false)}
                  className="ell-btn-secondary px-3 py-2"
                >
                  Close
                </button>
              </div>

              <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_280px]">
                <section className="rounded-xl border border-[#3A4354] bg-[#141820] p-4 text-sm text-[#C8C0B2]">
                  <p className="ell-kicker mb-2">Equipment</p>
                  <p className="mb-1">Weapon: {equippedWeapon?.name ?? "None"}</p>
                  <p className="mb-1">Armor: {equippedArmor?.name ?? "None"}</p>
                  <p>Current AC: {currentAc}</p>
                </section>

                <section className="rounded-xl border border-[#3A4354] bg-[#141820] p-4">
                  <p className="ell-kicker mb-2">Inventory List</p>
                  {inventoryRows.length > 0 ? (
                    <div className="max-h-[48vh] space-y-2 overflow-y-auto pr-1">
                      {inventoryRows.map((row) => {
                        const template = row.template;
                        const type = template?.itemType ?? "unknown";
                        const isEquipType = type === "weapon" || type === "armor";
                        const isConsumable = type === "consumable";
                        const isMaterial = type === "material";

                        return (
                          <div
                            key={row.id}
                            className={`rounded border p-2 ${selectedInventoryId === row.id ? "border-[#5A4A2A] bg-[#1A1F28]" : "border-[#2A3140] bg-[#11141B]"}`}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedInventoryId(row.id)}
                              className="w-full text-left"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="flex items-center font-medium text-[#F2EEE6]">
                                  <img
                                    src={iconForItemType(type)}
                                    alt={type}
                                    style={{
                                      width: 16,
                                      height: 16,
                                      marginRight: 6,
                                      opacity: 0.7,
                                      filter: "invert(1)"
                                    }}
                                  />
                                  {template?.name ?? row.itemTemplateId}
                                  {row.isEquipped ? (
                                    <span className="ml-2 rounded border border-[#5A4A2A] bg-[#1A1F28] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#E3C98B]">
                                      Equipped
                                    </span>
                                  ) : null}
                                </p>
                                <p className="text-xs text-[#8E877B]">x{row.quantity}</p>
                              </div>
                              <p className="text-xs text-[#8E877B]">Type: {type}</p>
                            </button>

                            <div className="mt-2 flex flex-wrap gap-2">
                              {isEquipType ? (
                                <button
                                  type="button"
                                  disabled={controlsDisabled || isTurnProcessing}
                                  onClick={() =>
                                    triggerIntent({
                                      source: "button",
                                      actionType: "equip",
                                      targetId: null,
                                      itemId: row.itemTemplateId,
                                      rawText: row.isEquipped
                                        ? `Unequip ${template?.name ?? row.itemTemplateId}`
                                        : `Equip ${template?.name ?? row.itemTemplateId}`
                                    })
                                  }
                                  className="ell-btn-secondary px-2 py-1 text-xs font-semibold disabled:opacity-50"
                                >
                                  {row.isEquipped ? "Unequip" : "Equip"}
                                </button>
                              ) : null}

                              {isConsumable ? (
                                <button
                                  type="button"
                                  disabled={controlsDisabled || isTurnProcessing}
                                  onClick={() =>
                                    triggerIntent({
                                      source: "button",
                                      actionType: "use-item",
                                      targetId: null,
                                      itemId: row.itemTemplateId,
                                      rawText: `Use ${template?.name ?? row.itemTemplateId}`
                                    })
                                  }
                                  className="ell-btn-primary px-2 py-1 text-xs font-semibold disabled:opacity-50"
                                >
                                  Use
                                </button>
                              ) : null}

                              {isMaterial ? (
                                <button
                                  type="button"
                                  onClick={() => setSelectedInventoryId(row.id)}
                                  className="ell-btn-secondary px-2 py-1 text-xs font-semibold"
                                >
                                  Inspect
                                </button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm italic text-[#8E877B]">Your pack is empty.</p>
                  )}
                </section>

                <section className="rounded-xl border border-[#5A4A2A] bg-[#1A1F28] p-4">
                  <p className="ell-kicker mb-2">Inspect</p>
                  <p className="mb-2 text-[#E3C98B]">
                    {selectedInventoryTemplate?.name ?? "Select an item"}
                  </p>
                  <p className="text-sm text-[#C8C0B2]">
                    {selectedInventoryTemplate?.description ?? "Item details will appear here."}
                  </p>
                </section>
              </div>
            </div>
          </div>
        </>
      ) : null}
      {companionManagerOpen ? (
        <>
          <div
            onClick={() => setCompanionManagerOpen(false)}
            className="fixed inset-0 z-40 bg-black/70 supports-[backdrop-filter:blur(0px)]:bg-black/55 supports-[backdrop-filter:blur(0px)]:backdrop-blur-[2px]"
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center px-6 pb-24 pt-8">
            <div className="w-full max-w-[780px] rounded-[22px] border border-[#5A4A2A] bg-[#11141B]/98 p-5 shadow-[0_30px_80px_rgba(0,0,0,0.55)]">
              <div className="mb-4 flex items-center justify-between border-b border-[#2A3140] pb-3">
                <h2 className="ell-title text-lg">Companion Management</h2>
                <button
                  type="button"
                  onClick={() => setCompanionManagerOpen(false)}
                  className="ell-btn-secondary px-3 py-2"
                >
                  Close
                </button>
              </div>
              <div className="space-y-2">
                {companionRows.map((companion) => {
                  const status = companion.isDead
                    ? "Dead"
                    : companion.isActive
                      ? "Active"
                      : "Inactive";
                  const canActivate = !companion.isDead && !companion.isActive && activeCompanionCount < 2;
                  return (
                    <article
                      key={companion.template.id}
                      className="rounded-lg border border-[#2A3140] bg-[#141820] p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-[#F2EEE6]">{companion.template.name}</p>
                          <p className="text-xs text-[#E3C98B]">{companion.className}</p>
                          <p className="mt-1 text-xs text-[#C8C0B2]">{companion.template.personality}</p>
                        </div>
                        <span
                          className={`rounded border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${
                            status === "Active"
                              ? "border-[#2B5C2B] text-[#8FE39A]"
                              : status === "Dead"
                                ? "border-[#8F232B] text-[#E2A8AD]"
                                : "border-[#2A3140] text-[#8E877B]"
                          }`}
                        >
                          {status === "Dead" ? "Fallen" : status}
                        </span>
                      </div>
                      <div className="mt-2 flex justify-end">
                        {companion.isDead ? null : companion.isActive ? (
                          <button
                            type="button"
                            disabled={controlsDisabled || isTurnProcessing}
                            onClick={() =>
                              companionMutation.mutate({
                                mode: "deactivate",
                                npcId: companion.template.id
                              })
                            }
                            className="ell-btn-secondary px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
                          >
                            Deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={controlsDisabled || isTurnProcessing || !canActivate}
                            onClick={() =>
                              companionMutation.mutate({
                                mode: "activate",
                                npcId: companion.template.id
                              })
                            }
                            className="ell-btn-primary px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
                          >
                            Activate
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </aside>
  );
}

