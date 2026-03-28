import { KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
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

type ActionBarAction = {
  id:
    | "attack"
    | "guard"
    | "run"
    | "hide"
    | "use-item"
    | "use-skill"
    | "talk"
    | "travel"
    | "craft"
    | "rest"
    | "inspect";
  label: string;
};

const fallbackActionsByPhase: Record<
  "exploration" | "combat" | "town" | "dialogue" | "rest",
  ActionBarAction[]
> = {
  exploration: [
    { id: "travel", label: "Travel" },
    { id: "attack", label: "Attack" },
    { id: "use-item", label: "Use Item" },
    { id: "inspect", label: "Inspect" },
    { id: "hide", label: "Hide" }
  ],
  combat: [
    { id: "attack", label: "Attack" },
    { id: "guard", label: "Guard" },
    { id: "run", label: "Run" },
    { id: "hide", label: "Hide" },
    { id: "use-item", label: "Use Item" },
    { id: "talk", label: "Negotiate" }
  ],
  town: [
    { id: "talk", label: "Speak" },
    { id: "travel", label: "Travel" },
    { id: "use-item", label: "Use Item" },
    { id: "inspect", label: "Inspect" }
  ],
  dialogue: [
    { id: "talk", label: "Talk" },
    { id: "travel", label: "Travel" },
    { id: "use-item", label: "Use Item" },
    { id: "inspect", label: "Inspect" }
  ],
  rest: [
    { id: "rest", label: "Rest" },
    { id: "talk", label: "Speak" },
    { id: "travel", label: "Travel" },
    { id: "use-item", label: "Use Item" },
    { id: "inspect", label: "Inspect" }
  ]
};

const fallbackTravelLocations = [
  { id: "loc-henesys-market", label: "Henesys Market" },
  { id: "loc-henesys-forest-margin", label: "Henesys Forest Margin" },
  { id: "loc-henesys-eastern-fields", label: "Henesys Eastern Fields" },
  { id: "loc-ant-tunnel", label: "Ant Tunnel" }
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
  const inferredPhase = ((): "exploration" | "combat" | "town" | "dialogue" | "rest" => {
    if (inCombat) return "combat";
    if (isSafeLocation) return "town";
    return "exploration";
  })();
  const phase = campaignState?.phase ?? inferredPhase;
  const availableActions = useMemo(() => {
    const fromCampaign = campaignState?.available_actions;
    if (fromCampaign && fromCampaign.length > 0) {
      return fromCampaign as ActionBarAction[];
    }
    return fallbackActionsByPhase[phase];
  }, [campaignState?.available_actions, phase]);
  const quickActionButtons = availableActions.filter((action) => action.id !== "travel");
  const canTravel = availableActions.some((action) => action.id === "travel");
  const canSearchForEnemies =
    !inCombat &&
    !isSafeLocation &&
    Boolean(scene?.locationId) &&
    availableActions.some((action) => action.id === "attack");
  const travelDestinations =
    campaignState?.availableTravelDestinations && campaignState.availableTravelDestinations.length > 0
      ? (() => {
          const filtered = campaignState.availableTravelDestinations
            .filter((entry) => entry.isAccessible !== false && !entry.isCurrent)
            .map((entry) => ({
              id: entry.id,
              label: entry.name
            }));
          return filtered.length > 0 ? filtered : [...fallbackTravelLocations];
        })()
      : [...fallbackTravelLocations];
  const previousPhaseRef = useRef<string | null>(null);
  const [phaseTransitionKey, setPhaseTransitionKey] = useState(0);

  useEffect(() => {
    if (previousPhaseRef.current && previousPhaseRef.current !== phase) {
      setPhaseTransitionKey((value) => value + 1);
    }
    previousPhaseRef.current = phase;
  }, [phase]);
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

  const onQuickAction = (action: ActionBarAction) => {
    if (controlsDisabled) return;
    if (action.id === "travel") return;

    if (action.id === "attack") {
      submitIntent({
        source: "button",
        actionType: "attack",
        targetId: firstEnemy?.instanceId ?? null,
        itemId: null,
        rawText: firstEnemy ? `Attack ${firstEnemy.name}` : "Attack",
        inputMode: "act"
      });
      return;
    }
    const actionType: PlayerIntent["actionType"] =
      action.id === "guard" ? "inspect" : (action.id as PlayerIntent["actionType"]);

    submitIntent({
      source: "button",
      actionType,
      targetId: null,
      itemId: null,
      rawText: action.label,
      inputMode: "act"
    });
  };

  const onTravel = (locationId: string, locationLabel?: string) => {
    if (controlsDisabled) return;
    submitIntent({
      source: "button",
      actionType: "travel",
      targetId: locationId,
      itemId: null,
      rawText: `Travel to ${locationLabel ?? locationId}`,
      inputMode: "act"
    });
  };

  return (
    <section className="border-t border-[#2A3140] bg-[rgba(17,20,27,0.96)] backdrop-blur-sm">
      <div className="mx-auto p-4">
      <div className="mb-3 rounded-lg border border-[#2A3140] bg-[#141820] p-3">
        <p className="ell-kicker mb-2">Actions</p>
        <div key={`${phase}-${phaseTransitionKey}`} className="ell-phase-transition flex flex-wrap gap-2">
          {quickActionButtons.map((action) => (
            <button
              key={`${action.id}-${action.label}`}
              type="button"
              onClick={() => onQuickAction(action)}
              disabled={controlsDisabled || isTurnProcessing}
              className="ell-btn-secondary px-3 py-1.5 text-xs font-medium uppercase tracking-wide disabled:cursor-not-allowed disabled:opacity-50"
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>

      {canTravel ? (
        <div className="mb-3 rounded-lg border border-[#2A3140] bg-[#141820] p-3">
          <p className="ell-kicker mb-2">Travel</p>
          <div className="flex flex-wrap gap-2">
            {travelDestinations.map((location) => (
              <button
                key={location.id}
                type="button"
                onClick={() => onTravel(location.id, location.label)}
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
      ) : null}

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
