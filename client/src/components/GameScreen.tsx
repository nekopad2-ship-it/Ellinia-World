import { useState } from "react";
import { HudPanel } from "./HudPanel";
import { InputArea } from "./InputArea";
import { QuestBoard } from "./QuestBoard";
import { StoryFeed } from "./StoryFeed";
import { DebugPanel } from "./DebugPanel";
import { useGameStore } from "./gameStore";

export default function GameScreen() {
  const [isQuestBoardOpen, setQuestBoardOpen] = useState(false);
  const campaignId = useGameStore((state) => state.campaignId);
  const locationId = useGameStore((state) => state.campaignState?.sceneState?.locationId ?? null);
  const campaignName = useGameStore((state) => state.campaignState?.campaign.name ?? "Campaign");
  const controlsDisabled = useGameStore((state) => state.controlsDisabled);
  const isTurnProcessing = useGameStore((state) => state.isTurnProcessing);
  const canVisitQuestBoard = locationId === "adventurers-guild";

  return (
    <div style={{ position: 'relative'}}>
      <div style={{ display: "flex", height: "100vh", overflow: "hidden", backgroundColor: "#0B0D12" }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, overflow: "hidden" }}>
          <div style={{ flexShrink: 0 }}>
            <header className="ell-panel-accent mx-auto mt-4 w-full max-w-[1600px] px-6 py-5">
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
            borderLeft: "1px solid #2A3140"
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
