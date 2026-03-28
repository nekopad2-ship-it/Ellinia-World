import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  debugCompleteQuest,
  debugGiveItem,
  debugKillEnemies,
  debugSetHp,
  debugSetXp,
  getCampaignState,
  unlockSkill
} from "./api";
import { useGameStore } from "./gameStore";

const DEBUG_PANEL_POSITION_KEY = "ellinia-debug-panel-position-v1";
const DEBUG_PANEL_MARGIN_PX = 16;
const DEBUG_PANEL_DEFAULT_WIDTH = 340;
const DEBUG_PANEL_DEFAULT_HEIGHT = 80;

type PanelPosition = {
  x: number;
  y: number;
};

type DragState = {
  offsetX: number;
  offsetY: number;
} | null;

function clampPanelPosition(
  position: PanelPosition,
  panelSize: { width: number; height: number }
): PanelPosition {
  if (typeof window === "undefined") return position;
  const maxX = Math.max(
    DEBUG_PANEL_MARGIN_PX,
    window.innerWidth - panelSize.width - DEBUG_PANEL_MARGIN_PX
  );
  const maxY = Math.max(
    DEBUG_PANEL_MARGIN_PX,
    window.innerHeight - panelSize.height - DEBUG_PANEL_MARGIN_PX
  );

  return {
    x: Math.min(Math.max(position.x, DEBUG_PANEL_MARGIN_PX), maxX),
    y: Math.min(Math.max(position.y, DEBUG_PANEL_MARGIN_PX), maxY)
  };
}

function readStoredPanelPosition(): PanelPosition | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(DEBUG_PANEL_POSITION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { x?: number; y?: number };
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number") return null;
    return { x: parsed.x, y: parsed.y };
  } catch {
    return null;
  }
}

export function DebugPanel() {
  const [collapsed, setCollapsed] = useState(true);
  const panelRef = useRef<HTMLElement | null>(null);
  const [dragState, setDragState] = useState<DragState>(null);
  const [position, setPosition] = useState<PanelPosition>(() => {
    if (typeof window === "undefined") {
      return {
        x: DEBUG_PANEL_MARGIN_PX,
        y: DEBUG_PANEL_MARGIN_PX
      };
    }
    const stored = readStoredPanelPosition();
    if (stored) {
      return clampPanelPosition(stored, {
        width: DEBUG_PANEL_DEFAULT_WIDTH,
        height: DEBUG_PANEL_DEFAULT_HEIGHT
      });
    }
    return {
      x: DEBUG_PANEL_MARGIN_PX,
      y: Math.max(DEBUG_PANEL_MARGIN_PX, window.innerHeight - 120)
    };
  });
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hpValue, setHpValue] = useState("1");
  const [xpValue, setXpValue] = useState("0");
  const [questId, setQuestId] = useState("");
  const [skillId, setSkillId] = useState("");
  const [itemTemplateId, setItemTemplateId] = useState("");
  const [itemQuantity, setItemQuantity] = useState("1");
  const queryClient = useQueryClient();
  const campaignId = useGameStore((state) => state.campaignId);
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);

  if (!import.meta.env.DEV) return null;
  if (!campaignId) return null;

  const panelSize = () => {
    const rect = panelRef.current?.getBoundingClientRect();
    return {
      width: rect?.width ?? DEBUG_PANEL_DEFAULT_WIDTH,
      height: rect?.height ?? DEBUG_PANEL_DEFAULT_HEIGHT
    };
  };

  const persistPanelPosition = (nextPosition: PanelPosition) => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(DEBUG_PANEL_POSITION_KEY, JSON.stringify(nextPosition));
  };

  const refreshCampaign = async () => {
    const state = await queryClient.fetchQuery({
      queryKey: ["campaign", campaignId],
      queryFn: () => getCampaignState(campaignId)
    });
    updateCampaignState(state);
  };

  const runAction = async (action: string, fn: () => Promise<unknown>) => {
    setBusyAction(action);
    setError(null);
    try {
      await fn();
      await refreshCampaign();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Debug action failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const startDrag = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;

    setDragState({
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    });
    event.preventDefault();
  };

  useEffect(() => {
    if (!dragState) return;

    const onMouseMove = (event: MouseEvent) => {
      const nextPosition = clampPanelPosition(
        {
          x: event.clientX - dragState.offsetX,
          y: event.clientY - dragState.offsetY
        },
        panelSize()
      );
      setPosition(nextPosition);
    };

    const stopDrag = () => {
      setDragState(null);
      setPosition((currentPosition) => {
        const clamped = clampPanelPosition(currentPosition, panelSize());
        persistPanelPosition(clamped);
        return clamped;
      });
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", stopDrag);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", stopDrag);
    };
  }, [dragState]);

  useEffect(() => {
    const onResize = () => {
      setPosition((currentPosition) =>
        clampPanelPosition(currentPosition, panelSize())
      );
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <aside
      ref={panelRef}
      className="fixed z-50 w-[340px] rounded-xl border border-[#5A4A2A] bg-[#11141B]/95 p-3 shadow-2xl shadow-black/60"
      style={{
        left: position.x,
        top: position.y,
        userSelect: dragState ? "none" : "auto"
      }}
    >
      <div
        onMouseDown={startDrag}
        className="mb-1 flex items-center gap-2 rounded border border-[#2A3140] bg-[#141820] px-2 py-1.5 cursor-move"
      >
        <p className="ell-kicker flex-1">Debug</p>
        <button
          type="button"
          onMouseDown={(event) => event.stopPropagation()}
          onClick={() => setCollapsed((value) => !value)}
          className="ell-btn-secondary px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em]"
        >
          {collapsed ? "Open" : "Hide"}
        </button>
      </div>

      {collapsed ? null : (
        <div className="mt-2 space-y-3">
          <div className="space-y-1">
            <p className="ell-kicker">Set HP</p>
            <div className="flex gap-2">
              <input
                value={hpValue}
                onChange={(event) => setHpValue(event.target.value)}
                className="w-full rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-sm text-[#F2EEE6]"
                placeholder="HP value"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction("set-hp", () => debugSetHp(campaignId, Number.parseInt(hpValue, 10)))
                }
                className="ell-btn-primary px-3 py-1 text-xs font-semibold disabled:opacity-60"
              >
                Apply
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <p className="ell-kicker">Set XP</p>
            <div className="flex gap-2">
              <input
                value={xpValue}
                onChange={(event) => setXpValue(event.target.value)}
                className="w-full rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-sm text-[#F2EEE6]"
                placeholder="XP value"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction("set-xp", () => debugSetXp(campaignId, Number.parseInt(xpValue, 10)))
                }
                className="ell-btn-primary px-3 py-1 text-xs font-semibold disabled:opacity-60"
              >
                Apply
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <p className="ell-kicker">
              Kill All Enemies
            </p>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => runAction("kill-enemies", () => debugKillEnemies(campaignId))}
              className="w-full rounded border border-[#8F232B] bg-[#2B1316] px-3 py-1.5 text-xs font-semibold text-[#E2A8AD] disabled:opacity-60"
            >
              Kill All Enemies
            </button>
          </div>

          <div className="space-y-1">
            <p className="ell-kicker">
              Complete Quest
            </p>
            <div className="flex gap-2">
              <input
                value={questId}
                onChange={(event) => setQuestId(event.target.value)}
                className="w-full rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-sm text-[#F2EEE6]"
                placeholder="quest progress id"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => runAction("complete-quest", () => debugCompleteQuest(campaignId, questId))}
                className="ell-btn-primary px-3 py-1 text-xs font-semibold disabled:opacity-60"
              >
                Apply
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <p className="ell-kicker">Unlock Skill</p>
            <div className="flex gap-2">
              <input
                value={skillId}
                onChange={(event) => setSkillId(event.target.value)}
                className="w-full rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-sm text-[#F2EEE6]"
                placeholder="skill template id"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => runAction("unlock-skill", () => unlockSkill(campaignId, skillId))}
                className="ell-btn-secondary px-3 py-1 text-xs font-semibold disabled:opacity-60"
              >
                Apply
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <p className="ell-kicker">Give Item</p>
            <input
              value={itemTemplateId}
              onChange={(event) => setItemTemplateId(event.target.value)}
              className="w-full rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-sm text-[#F2EEE6]"
              placeholder="item template id"
            />
            <div className="flex gap-2">
              <input
                value={itemQuantity}
                onChange={(event) => setItemQuantity(event.target.value)}
                className="w-full rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-sm text-[#F2EEE6]"
                placeholder="quantity"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction("give-item", () =>
                    debugGiveItem(
                      campaignId,
                      itemTemplateId,
                      Number.parseInt(itemQuantity, 10)
                    )
                  )
                }
                className="ell-btn-primary px-3 py-1 text-xs font-semibold disabled:opacity-60"
              >
                Apply
              </button>
            </div>
          </div>

          {busyAction ? (
            <p className="text-xs text-[#8E877B]">Running {busyAction}...</p>
          ) : null}
          {error ? <p className="text-xs text-[#E2A8AD]">{error}</p> : null}
        </div>
      )}
    </aside>
  );
}
