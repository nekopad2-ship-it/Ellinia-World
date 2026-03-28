import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { acceptQuest, getCampaignQuests, getCampaignState, getQuestTemplates } from "./api";
import { useGameStore } from "./gameStore";

function questProgressText(
  progressJson: string,
  questType:
    | "kill"
    | "delivery"
    | "escort"
    | "investigation"
    | "dungeon_clear"
    | "festival_escort"
    | "rift_response"
    | "travel"
    | "interaction"
    | "hybrid"
): string {
  const progress = (() => {
    try {
      return JSON.parse(progressJson) as {
        killed?: number;
      required?: number;
      delivered?: boolean;
      escorted?: boolean;
      completed?: boolean;
      progressCount?: number;
    };
    } catch {
      return {};
    }
  })();

  if (questType === "kill") {
    return `${progress.killed ?? 0} / ${progress.required ?? 0}`;
  }
  if (questType === "delivery") {
    return progress.delivered ? "Delivered" : "Pending";
  }
  if (questType === "escort" || questType === "festival_escort") {
    return progress.escorted ? "Escorted" : "Pending";
  }
  if (progress.completed) return "Complete";
  if (typeof progress.required === "number") {
    return `${progress.killed ?? progress.progressCount ?? 0} / ${progress.required}`;
  }
  return "In progress";
}

export function QuestBoard({
  campaignId,
  open,
  onClose
}: {
  campaignId: string;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);
  const templatesQuery = useQuery({
    queryKey: ["quest-templates"],
    queryFn: getQuestTemplates,
    enabled: open
  });
  const campaignQuestsQuery = useQuery({
    queryKey: ["campaign-quests", campaignId],
    queryFn: () => getCampaignQuests(campaignId),
    enabled: open
  });

  const acceptedTemplateIds = new Set(
    (campaignQuestsQuery.data ?? []).map((entry) => entry.questTemplateId)
  );
  const activeTemplateIds = new Set(
    (campaignQuestsQuery.data ?? [])
      .filter((entry) => entry.status === "active")
      .map((entry) => entry.questTemplateId)
  );
  const availableQuests = useMemo(
    () =>
      (templatesQuery.data ?? []).filter((quest) => {
        if (quest.isRepeatable) return !activeTemplateIds.has(quest.id);
        return !acceptedTemplateIds.has(quest.id);
      }),
    [templatesQuery.data, campaignQuestsQuery.data]
  );
  const activeQuests = (campaignQuestsQuery.data ?? []).filter((quest) => quest.status === "active");
  const completedQuests = (campaignQuestsQuery.data ?? []).filter(
    (quest) => quest.status === "completed"
  );

  const acceptMutation = useMutation({
    mutationFn: async (questId: string) => acceptQuest(campaignId, questId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["campaign-quests", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] })
      ]);
      const refreshedState = await queryClient.fetchQuery({
        queryKey: ["campaign", campaignId],
        queryFn: () => getCampaignState(campaignId)
      });
      queryClient.setQueryData(["campaign", campaignId], refreshedState);
      updateCampaignState(refreshedState);
    }
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 bg-black/55 p-4 backdrop-blur-[2px]">
      <div className="mx-auto max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#5A4A2A] bg-[#11141B]/98 p-5 shadow-[0_30px_80px_rgba(0,0,0,0.55)]">
        <div className="mb-4 flex items-center justify-between border-b border-[#2A3140] pb-4">
          <h2 className="ell-title text-lg">Quest Board</h2>
          <button type="button" onClick={onClose} className="ell-btn-secondary px-3 py-1 text-sm">
            Close
          </button>
        </div>

        <div className="space-y-4">
          <section>
            <h3 className="ell-kicker mb-2">Available</h3>
            <div className="space-y-2">
              {availableQuests.map((quest) => (
                <div key={quest.id} className="rounded-lg border border-[#2A3140] bg-[#141820] p-3">
                  <p className="font-medium text-[#F2EEE6]">{quest.name}</p>
                  <p className="text-sm text-[#C8C0B2]">{quest.description}</p>
                  <p className="mt-1 text-xs text-[#E3C98B]">XP Reward: {quest.xpReward}</p>
                  <p className="mt-1 text-xs text-[#E3C98B]">
                    Mesos Reward: {quest.rewardMesos ?? 0}
                  </p>
                  <button
                    type="button"
                    onClick={() => acceptMutation.mutate(quest.id)}
                    disabled={acceptMutation.isPending}
                    className="ell-btn-primary mt-2 px-3 py-1 text-sm font-semibold disabled:opacity-60"
                  >
                    Accept
                  </button>
                </div>
              ))}
              {availableQuests.length === 0 ? (
                <p className="text-sm text-[#8E877B]">No available quests.</p>
              ) : null}
            </div>
          </section>

          <section>
            <h3 className="ell-kicker mb-2">Active</h3>
            <div className="space-y-2">
              {activeQuests.map((quest) => (
                <div key={quest.id} className="rounded-lg border border-[#2A3140] bg-[#141820] p-3">
                  <p className="font-medium text-[#F2EEE6]">{quest.template.name}</p>
                  <p className="text-sm text-[#C8C0B2]">{quest.template.description}</p>
                  <p className="mt-1 text-xs text-[#8E877B]">
                    Progress: {questProgressText(quest.progressJson, quest.template.questType)}
                  </p>
                </div>
              ))}
              {activeQuests.length === 0 ? (
                <p className="text-sm text-[#8E877B]">No active quests.</p>
              ) : null}
            </div>
          </section>

          <section>
            <h3 className="ell-kicker mb-2">Completed</h3>
            <div className="space-y-2">
              {completedQuests.map((quest) => (
                <div
                  key={quest.id}
                  className="rounded-lg border border-[#2A3140] bg-[#141820] p-3 text-[#8E877B]"
                >
                  <p className="font-medium">{quest.template.name} ✓</p>
                </div>
              ))}
              {completedQuests.length === 0 ? (
                <p className="text-sm text-[#8E877B]">No completed quests.</p>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
