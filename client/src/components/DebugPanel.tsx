import { useState } from "react";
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

export function DebugPanel() {
  const [collapsed, setCollapsed] = useState(true);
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

  return (
    <aside className="fixed bottom-4 left-4 z-50 w-[340px] rounded-xl border border-[#5A4A2A] bg-[#11141B]/95 p-3 shadow-2xl shadow-black/60">
      <button
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        className="ell-btn-secondary w-full px-3 py-2 text-left text-xs font-semibold uppercase tracking-[0.16em]"
      >
        Debug
      </button>

      {collapsed ? null : (
        <div className="mt-3 space-y-3">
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
