import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HudPanel } from "./HudPanel";
import { InputArea } from "./InputArea";
import { QuestBoard } from "./QuestBoard";
import { StoryFeed } from "./StoryFeed";
import { DebugPanel } from "./DebugPanel";
import { getCampaignState, getPromptPresets, patchCampaign } from "./api";
import { useGameStore } from "./gameStore";

export default function GameScreen() {
  const queryClient = useQueryClient();
  const [isQuestBoardOpen, setQuestBoardOpen] = useState(false);
  const campaignId = useGameStore((state) => state.campaignId);
  const campaignState = useGameStore((state) => state.campaignState);
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);
  const leaveGameToCampaignSelect = useGameStore((state) => state.leaveGameToCampaignSelect);
  const locationId = useGameStore((state) => state.campaignState?.sceneState?.locationId ?? null);
  const campaignName = useGameStore((state) => state.campaignState?.campaign.name ?? "Campaign");
  const controlsDisabled = useGameStore((state) => state.controlsDisabled);
  const isTurnProcessing = useGameStore((state) => state.isTurnProcessing);
  const canVisitQuestBoard = locationId === "adventurers-guild";
  const activePresetId = campaignState?.activePresetId ?? campaignState?.campaign.activePresetId ?? null;

  const promptPresetsQuery = useQuery({
    queryKey: ["settings", "prompt-presets"],
    queryFn: getPromptPresets,
    enabled: Boolean(campaignId)
  });
  const presetMutation = useMutation({
    mutationFn: async (nextPresetId: string | null) => {
      if (!campaignId) throw new Error("No campaign loaded.");
      await patchCampaign(campaignId, { activePresetId: nextPresetId });
    },
    onSuccess: async () => {
      if (!campaignId) return;
      const refreshedState = await queryClient.fetchQuery({
        queryKey: ["campaign", campaignId],
        queryFn: () => getCampaignState(campaignId)
      });
      updateCampaignState(refreshedState);
    }
  });

  return (
    <div style={{ position: "relative" }}>
      <div style={{ display: "flex", height: "100vh", overflow: "hidden", backgroundColor: "#0B0D12" }}>
        <div
          style={{
            width: "48px",
            flexShrink: 0,
            height: "100%",
            backgroundColor: "#0B0D12",
            borderRight: "1px solid #2A3140",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            paddingTop: "48px",
            gap: "12px"
          }}
        >
          <button
            type="button"
            disabled
            className="flex h-9 w-9 items-center justify-center rounded border border-[#2A3140] bg-[#141820] text-[#E3C98B] opacity-60"
            title="Persona is in right sidebar"
          >
            P
          </button>
          <button
            type="button"
            disabled
            className="flex h-9 w-9 items-center justify-center rounded border border-[#2A3140] bg-[#141820] text-[#E3C98B] opacity-60"
            title="Coming Soon"
          >
            T
          </button>
          <button
            type="button"
            disabled
            className="flex h-9 w-9 items-center justify-center rounded border border-[#2A3140] bg-[#141820] text-[#E3C98B] opacity-60"
            title="Coming Soon"
          >
            S
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, overflow: "hidden" }}>
          <div style={{ flexShrink: 0 }}>
            <header className="ell-panel-accent mx-auto mt-4 w-full max-w-[1600px] px-6 py-5">
              <button
                type="button"
                onClick={leaveGameToCampaignSelect}
                className="mb-3 rounded border border-[#2A3140] bg-[#141820] px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-[#C8C0B2] transition hover:border-[#5A4A2A] hover:text-[#F2EEE6]"
              >
                Back to Campaigns
              </button>
              <h1 className="ell-title text-xl text-[#F2EEE6] md:text-2xl">Ellinia</h1>
              <p className="ell-title mt-1 text-sm text-[#F2EEE6]">{campaignName}</p>
              {canVisitQuestBoard ? (
                <button
                  type="button"
                  onClick={() => setQuestBoardOpen(true)}
                  disabled={controlsDisabled || isTurnProcessing}
                  className="ell-btn-primary mt-3 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] disabled:opacity-50"
                >
                  Visit Quest Board
                </button>
              ) : null}
              <div className="mt-3 max-w-[340px]">
                <p className="mb-1 text-[11px] uppercase tracking-[0.16em] text-[#8E877B]">Prompt Preset</p>
                <select
                  value={activePresetId ?? ""}
                  onChange={(event) => presetMutation.mutate(event.target.value.trim() || null)}
                  disabled={
                    !campaignId ||
                    controlsDisabled ||
                    isTurnProcessing ||
                    presetMutation.isPending ||
                    promptPresetsQuery.isLoading
                  }
                  className="w-full rounded border border-[#2A3140] bg-[#141820] px-3 py-2 text-sm text-[#F2EEE6] outline-none"
                >
                  <option value="">Default (Hardcoded)</option>
                  {(promptPresetsQuery.data ?? []).map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.is_default ? `${preset.name} (Default)` : preset.name}
                    </option>
                  ))}
                </select>
                {presetMutation.error ? (
                  <p className="mt-1 text-xs text-[#E2A8AD]">{presetMutation.error.message}</p>
                ) : null}
                {promptPresetsQuery.error ? (
                  <p className="mt-1 text-xs text-[#E2A8AD]">Failed to load prompt presets.</p>
                ) : null}
              </div>
            </header>
          </div>

          <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
            <StoryFeed />
          </div>

          <div style={{ flexShrink: 0 }}>
            <InputArea />
          </div>
        </div>

        <div
          style={{
            width: "380px",
            flexShrink: 0,
            height: "100%",
            overflowY: "auto",
            borderLeft: "1px solid #2A3140",
            backgroundColor: "#0B0D12"
          }}
        >
          <HudPanel />
        </div>
      </div>

      {campaignId ? (
        <QuestBoard
          campaignId={campaignId}
          open={isQuestBoardOpen}
          onClose={() => setQuestBoardOpen(false)}
        />
      ) : null}

      <DebugPanel />
    </div>
  );
}

export { GameScreen };
