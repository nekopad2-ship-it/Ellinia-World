import { KeyboardEvent, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { PlayerIntent } from "@ellinia/shared";
import {
  getCampaignState,
  invokeGreatSage,
  invokeThreadSight,
  postTurnStream,
  type TurnPartialStreamResult,
  startEncounter
} from "./api";
import { useGameStore } from "./gameStore";
import { isAbortError, useStream } from "../hooks/useStream";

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
  const stream = useStream();
  const queryClient = useQueryClient();
  const campaignId = useGameStore((state) => state.campaignId);
  const campaignState = useGameStore((state) => state.campaignState);
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);
  const controlsDisabled = useGameStore((state) => state.controlsDisabled);
  const isTurnProcessing = useGameStore((state) => state.isTurnProcessing);
  const setGameOver = useGameStore((state) => state.setGameOver);
  const setTurnProcessing = useGameStore((state) => state.setTurnProcessing);
  const startStreamingTurn = useGameStore((state) => state.startStreamingTurn);
  const setStreamingAssistantIdentity = useGameStore((state) => state.setStreamingAssistantIdentity);
  const appendStreamingNarrationToken = useGameStore((state) => state.appendStreamingNarrationToken);
  const completeStreamingTurn = useGameStore((state) => state.completeStreamingTurn);
  const discardStreamingTurn = useGameStore((state) => state.discardStreamingTurn);
  const setActiveStreamCancel = useGameStore((state) => state.setActiveStreamCancel);
  const cancelActiveStream = useGameStore((state) => state.cancelActiveStream);
  const inputText = useGameStore((state) => state.inputText);
  const setInputText = useGameStore((state) => state.setInputText);
  const inputMode = useGameStore((state) => state.inputMode);
  const setInputMode = useGameStore((state) => state.setInputMode);
  const clearInput = useGameStore((state) => state.clearInput);
  const [streamWarning, setStreamWarning] = useState<string | null>(null);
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
  const refreshCampaignState = async () => {
    if (!campaignId) return;
    const refreshedState = await queryClient.fetchQuery({
      queryKey: ["campaign", campaignId],
      queryFn: () => getCampaignState(campaignId)
    });
    updateCampaignState(refreshedState);
  };

  type StreamedTurnMutationResult = Awaited<ReturnType<typeof postTurnStream>> | { aborted: true };
  type CompletedTurnResult = Exclude<
    StreamedTurnMutationResult,
    { aborted: true } | TurnPartialStreamResult
  >;

  const turnMutation = useMutation({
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
    onSuccess: async (data, intent) => {
      if ("aborted" in data && data.aborted) {
        completeStreamingTurn();
        clearInput();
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
        clearInput();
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
        clearInput();
        await refreshCampaignState();
        return;
      }

      clearInput();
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

  const greatSageMutation = useMutation({
    mutationFn: async () => {
      if (!campaignId) throw new Error("No campaign loaded.");
      return invokeGreatSage(campaignId, inputText.trim() || undefined);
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

  const threadSightMutation = useMutation({
    mutationFn: async () => {
      if (!campaignId) throw new Error("No campaign loaded.");
      if (firstEnemy) {
        return invokeThreadSight(campaignId, {
          targetType: "enemy",
          targetId: firstEnemy.instanceId
        });
      }
      return invokeThreadSight(campaignId, {
        targetType: "location",
        targetId: scene?.locationId
      });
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
      rawText: inputText.trim(),
      inputMode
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
        rawText: `Attack ${firstEnemy.name}`,
        inputMode: "act"
      });
      return;
    }

    submitIntent({
      source: "button",
      actionType,
      targetId: null,
      itemId: null,
      rawText: label,
      inputMode: "act"
    });
  };

  const onTravel = (locationId: string) => {
    if (controlsDisabled) return;
    submitIntent({
      source: "button",
      actionType: "travel",
      targetId: locationId,
      itemId: null,
      rawText: `Travel to ${locationId}`,
      inputMode: "act"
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
      <div className="mb-2 flex flex-wrap gap-2 border-t border-[#2A3140] pt-2">
        {(
          [
            { label: "Say", value: "say" },
            { label: "Act", value: "act" },
            { label: "Free-Story", value: "free-story" }
          ] as const
        ).map((mode) => (
          <button
            key={mode.value}
            type="button"
            onClick={() => setInputMode(mode.value)}
            disabled={controlsDisabled || isTurnProcessing}
            className={`rounded-md border px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] ${
              inputMode === mode.value
                ? "border-[#5A4A2A] bg-[#2B2112] text-[#E3C98B]"
                : "border-[#2A3140] bg-[#141820] text-[#C8C0B2]"
            } disabled:opacity-60`}
          >
            {mode.label}
          </button>
        ))}
      </div>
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
              rawText: inputText.trim(),
              inputMode
            })
          }
          className="ell-btn-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
        >
          {isTurnProcessing ? "Submitting..." : "Submit"}
        </button>
        {isTurnProcessing ? (
          <button
            type="button"
            onClick={() => cancelActiveStream()}
            className="rounded-md border border-[#8F232B] bg-[#2B1316] px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#E2A8AD]"
          >
            Cancel
          </button>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={controlsDisabled || isTurnProcessing}
          onClick={() => greatSageMutation.mutate()}
          className="rounded-md border border-[#405437] bg-[#111B14] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#A2C98A] disabled:opacity-60"
        >
          Great Sage
        </button>
        <button
          type="button"
          disabled={controlsDisabled || isTurnProcessing}
          onClick={() => threadSightMutation.mutate()}
          className="rounded-md border border-[#2A3140] bg-[#101722] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#9FC3DA] disabled:opacity-60"
        >
          Thread Sight
        </button>
      </div>
      {turnMutation.error ? (
        <p className="mt-2 text-sm text-[#E2A8AD]">{turnMutation.error.message}</p>
      ) : null}
      {streamWarning ? (
        <p className="mt-2 text-sm text-[#C9B27A]">{streamWarning}</p>
      ) : null}
      {encounterMutation.error ? (
        <p className="mt-2 text-sm text-[#E2A8AD]">{encounterMutation.error.message}</p>
      ) : null}
      {greatSageMutation.error ? (
        <p className="mt-2 text-sm text-[#E2A8AD]">{greatSageMutation.error.message}</p>
      ) : null}
      {threadSightMutation.error ? (
        <p className="mt-2 text-sm text-[#E2A8AD]">{threadSightMutation.error.message}</p>
      ) : null}
      </div>
    </section>
  );
}
