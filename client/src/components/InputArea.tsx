import { KeyboardEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { PlayerIntent } from "@ellinia/shared";
import { getCampaignState, postTurn, startEncounter } from "./api";
import { useGameStore } from "./gameStore";

const quickActions: Array<{ label: string; actionType: PlayerIntent["actionType"] }> = [
  { label: "Attack", actionType: "attack" },
  { label: "Guard", actionType: "inspect" },
  { label: "Run", actionType: "run" },
  { label: "Hide", actionType: "hide" },
  { label: "Rest", actionType: "rest" },
  { label: "Use Item", actionType: "use-item" },
  { label: "Talk", actionType: "talk" }
];

const travelLocations = [
  { id: "henesys-town", label: "Henesys Town" },
  { id: "adventurers-guild", label: "Adventurer's Guild" },
  { id: "henesys-outskirts", label: "Henesys Outskirts" }
] as const;

type ActiveEnemy = {
  instanceId: string;
  name: string;
};

export function InputArea() {
  const queryClient = useQueryClient();
  const campaignId = useGameStore((state) => state.campaignId);
  const campaignState = useGameStore((state) => state.campaignState);
  const addStoryEntry = useGameStore((state) => state.addStoryEntry);
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);
  const controlsDisabled = useGameStore((state) => state.controlsDisabled);
  const isTurnProcessing = useGameStore((state) => state.isTurnProcessing);
  const setGameOver = useGameStore((state) => state.setGameOver);
  const setTurnProcessing = useGameStore((state) => state.setTurnProcessing);
  const inputText = useGameStore((state) => state.inputText);
  const setInputText = useGameStore((state) => state.setInputText);
  const clearInput = useGameStore((state) => state.clearInput);
  const scene = campaignState?.sceneState;

  const activeEnemies = (() => {
    if (!scene?.activeEnemiesJson) return [] as ActiveEnemy[];
    try {
      const parsed = JSON.parse(scene.activeEnemiesJson) as ActiveEnemy[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();
  const firstEnemy = activeEnemies[0];
  const inCombat = Boolean(scene?.inCombat);
  const isSafeLocation = Boolean(scene?.locationIsSafe);
  const canSearchForEnemies = !inCombat && !isSafeLocation && Boolean(scene?.locationId);

  const turnMutation = useMutation({
    mutationFn: async (intent: PlayerIntent) => {
      if (!campaignId) throw new Error("No campaign loaded.");
      return postTurn(campaignId, intent);
    },
    onMutate: async () => {
      setTurnProcessing(true);
    },
    onSuccess: async (data, intent) => {
      if (data.rejectionReason === "death") {
        addStoryEntry("Game Over", data.narration);
        setGameOver(true);
        clearInput();
        if (!campaignId) return;
        const refreshedState = await queryClient.fetchQuery({
          queryKey: ["campaign", campaignId],
          queryFn: () => getCampaignState(campaignId)
        });
        updateCampaignState(refreshedState);
        return;
      }

      if (data.narration.trim().length > 0) {
        addStoryEntry(
          intent.rawText ?? `Action: ${intent.actionType}`,
          data.narration,
          "resolvedResult" in data ? data.resolvedResult : null
        );
      }
      clearInput();

      if (!campaignId) return;
      const refreshedState = await queryClient.fetchQuery({
        queryKey: ["campaign", campaignId],
        queryFn: () => getCampaignState(campaignId)
      });
      updateCampaignState(refreshedState);
    },
    onSettled: () => {
      setTurnProcessing(false);
    }
  });

  const encounterMutation = useMutation({
    mutationFn: async () => {
      if (!campaignId) throw new Error("No campaign loaded.");
      if (!scene?.locationId) throw new Error("No active location.");
      return startEncounter(campaignId, { locationId: scene.locationId });
    },
    onMutate: async () => {
      setTurnProcessing(true);
    },
    onSuccess: async () => {
      if (!campaignId) return;
      const refreshedState = await queryClient.fetchQuery({
        queryKey: ["campaign", campaignId],
        queryFn: () => getCampaignState(campaignId)
      });
      updateCampaignState(refreshedState);
    },
    onSettled: () => {
      setTurnProcessing(false);
    }
  });

  const submitIntent = (intent: PlayerIntent) => {
    if (controlsDisabled || isTurnProcessing) return;
    turnMutation.mutate(intent);
  };

  const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (controlsDisabled) return;
    if (!inputText.trim()) return;
    submitIntent({
      source: "freeform-ai",
      actionType: "inspect",
      targetId: null,
      itemId: null,
      rawText: inputText.trim()
    });
  };

  const onQuickAction = (actionType: PlayerIntent["actionType"], label: string) => {
    if (controlsDisabled) return;
    if (actionType === "attack") {
      if (!inCombat || !firstEnemy) return;
      submitIntent({
        source: "button",
        actionType: "attack",
        targetId: firstEnemy.instanceId,
        itemId: null,
        rawText: `Attack ${firstEnemy.name}`
      });
      return;
    }

    submitIntent({
      source: "button",
      actionType,
      targetId: null,
      itemId: null,
      rawText: label
    });
  };

  const onTravel = (locationId: string) => {
    if (controlsDisabled) return;
    submitIntent({
      source: "button",
      actionType: "travel",
      targetId: locationId,
      itemId: null,
      rawText: `Travel to ${locationId}`
    });
  };

  return (
    <section className="border-t border-[#2A3140] bg-[rgba(17,20,27,0.96)] backdrop-blur-sm">
      <div className="mx-auto p-4">
      <div className="mb-3 rounded-lg border border-[#2A3140] bg-[#141820] p-3">
        <p className="ell-kicker mb-2">Actions</p>
        <div className="flex flex-wrap gap-2">
          {quickActions.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={() => onQuickAction(action.actionType, action.label)}
              disabled={
                controlsDisabled ||
                isTurnProcessing ||
                (action.actionType === "attack" && !inCombat)
              }
              title={action.actionType === "attack" && !inCombat ? "No enemies to attack." : undefined}
              className="ell-btn-secondary px-3 py-1.5 text-xs font-medium uppercase tracking-wide disabled:cursor-not-allowed disabled:opacity-50"
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-3 rounded-lg border border-[#2A3140] bg-[#141820] p-3">
        <p className="ell-kicker mb-2">Travel</p>
        <div className="flex flex-wrap gap-2">
          {travelLocations.map((location) => (
            <button
              key={location.id}
              type="button"
              onClick={() => onTravel(location.id)}
              disabled={
                controlsDisabled || isTurnProcessing || inCombat
              }
              title={inCombat ? "You cannot travel during combat" : undefined}
              className="ell-btn-secondary px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50"
            >
              {location.label}
            </button>
          ))}
        </div>
      </div>

      {canSearchForEnemies ? (
        <div className="mb-3 rounded-lg border border-[#2A3140] bg-[#141820] p-3">
          <p className="ell-kicker mb-2">Encounter</p>
          <button
            type="button"
            onClick={() => encounterMutation.mutate()}
            disabled={controlsDisabled || isTurnProcessing}
            className="rounded-md border border-[#8F232B] bg-[#2B1316] px-3 py-1.5 text-sm font-semibold text-[#E2A8AD] transition hover:brightness-110 disabled:opacity-60"
          >
            {isTurnProcessing ? "Searching..." : "Search for Enemies"}
          </button>
        </div>
      ) : null}

      <p className="ell-kicker p-2">Freeform Command</p>
      <div className="flex gap-2 border-t border-[#2A3140] pt-3">
        <input
          value={inputText}
          onChange={(event) => setInputText(event.target.value)}
          onKeyDown={onEnter}
          placeholder="Type your action..."
          disabled={controlsDisabled}
          className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-sm text-[#F2EEE6] outline-none ring-0 placeholder:text-[#8E877B] focus:border-[#5A4A2A]"
        />
        <button
          type="button"
          disabled={
            controlsDisabled || isTurnProcessing || !inputText.trim()
          }
          onClick={() =>
            submitIntent({
              source: "freeform-ai",
              actionType: "inspect",
              targetId: null,
              itemId: null,
              rawText: inputText.trim()
            })
          }
          className="ell-btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
        >
          {isTurnProcessing ? "Submitting..." : "Submit"}
        </button>
      </div>
      {turnMutation.error ? (
        <p className="mt-2 text-sm text-[#E2A8AD]">{turnMutation.error.message}</p>
      ) : null}
      {encounterMutation.error ? (
        <p className="mt-2 text-sm text-[#E2A8AD]">{encounterMutation.error.message}</p>
      ) : null}
      </div>
    </section>
  );
}
