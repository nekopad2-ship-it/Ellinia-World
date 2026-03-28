import type { ChatMessageMetadata, WriterVariantGroup } from "@ellinia/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  branchConversation,
  editLastResponse,
  getCampaignState,
  retryLastResponse,
  selectResponseVariant
} from "./api";
import { useGameStore } from "./gameStore";

function roleStyle(role: string) {
  switch (role) {
    case "user":
      return {
        wrapper: "justify-end",
        border: "border-[#5A4A2A]",
        bg: "bg-[#1A1F28]",
        roleColor: "text-[#E3C98B]",
        contentColor: "text-[#F2EEE6]",
        label: "You"
      };
    case "narrator":
      return {
        wrapper: "justify-start",
        border: "border-[#2A3140]",
        bg: "bg-[#141820]",
        roleColor: "text-[#8E877B]",
        contentColor: "text-[#C8C0B2]",
        label: "Narrator"
      };
    case "char":
      return {
        wrapper: "justify-start",
        border: "border-[#2A3B4A]",
        bg: "bg-[#101821]",
        roleColor: "text-[#9FC3DA]",
        contentColor: "text-[#E2ECF4]",
        label: "Character"
      };
    case "great-sage":
      return {
        wrapper: "justify-start",
        border: "border-[#405437]",
        bg: "bg-[#111B14]",
        roleColor: "text-[#A2C98A]",
        contentColor: "text-[#E6F0DF]",
        label: "Great Sage"
      };
    case "system":
      return {
        wrapper: "justify-center",
        border: "border-[#2A3140]",
        bg: "bg-[#0F131A]",
        roleColor: "text-[#8E877B]",
        contentColor: "text-[#C8C0B2]",
        label: "System"
      };
    default:
      return {
        wrapper: "justify-start",
        border: "border-[#2A3140]",
        bg: "bg-[#121722]",
        roleColor: "text-[#A7AFBC]",
        contentColor: "text-[#D9DEE6]",
        label: "Message"
      };
  }
}

function isAssistantRole(role: string) {
  return role === "char" || role === "narrator" || role === "great-sage" || role === "system";
}

function parseMessageMetadata(metadataJson: string | null): ChatMessageMetadata | null {
  if (!metadataJson) return null;
  try {
    return JSON.parse(metadataJson) as ChatMessageMetadata;
  } catch {
    return null;
  }
}

function selectedVariantIndex(group: WriterVariantGroup): number {
  const index = group.variants.findIndex((variant) => variant.id === group.selectedVariantId);
  return index >= 0 ? index : group.variants.length - 1;
}

export function StoryFeed() {
  const queryClient = useQueryClient();
  const campaignId = useGameStore((state) => state.campaignId);
  const campaignState = useGameStore((state) => state.campaignState);
  const updateCampaignState = useGameStore((state) => state.updateCampaignState);
  const transcriptEntries = useGameStore((state) => state.transcriptEntries);
  const isGameOver = useGameStore((state) => state.isGameOver);
  const isTurnProcessing = useGameStore((state) => state.isTurnProcessing);
  const streamingAssistantMessageId = useGameStore((state) => state.streamingAssistantMessageId);
  const isAwaitingNarrationToken = useGameStore((state) => state.isAwaitingNarrationToken);
  const endRef = useRef<HTMLDivElement>(null);
  const previousLengthRef = useRef(0);

  const threadCharacter = campaignState?.characterCard ?? null;
  const companionNameByNpcId = new Map(
    (campaignState?.companionTemplates ?? []).map((companion) => [companion.id, companion.name] as const)
  );

  const [writerControlError, setWriterControlError] = useState<string | null>(null);
  const [editingUserMessageId, setEditingUserMessageId] = useState<string | null>(null);
  const [editedUserContent, setEditedUserContent] = useState("");

  const refreshCampaignState = async () => {
    if (!campaignId) return;
    await queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] });
    const refreshedState = await queryClient.fetchQuery({
      queryKey: ["campaign", campaignId],
      queryFn: () => getCampaignState(campaignId)
    });
    updateCampaignState(refreshedState);
  };

  const retryMutation = useMutation({
    mutationFn: async () => {
      if (!campaignId) throw new Error("No campaign loaded.");
      return retryLastResponse(campaignId);
    },
    onMutate: () => {
      setWriterControlError(null);
    },
    onSuccess: refreshCampaignState,
    onError: (error) => {
      setWriterControlError(error.message);
    }
  });

  const editMutation = useMutation({
    mutationFn: async (nextContent: string) => {
      if (!campaignId) throw new Error("No campaign loaded.");
      return editLastResponse(campaignId, nextContent);
    },
    onMutate: () => {
      setWriterControlError(null);
    },
    onSuccess: async () => {
      setEditingUserMessageId(null);
      setEditedUserContent("");
      await refreshCampaignState();
    },
    onError: (error) => {
      setWriterControlError(error.message);
    }
  });

  const selectVariantMutation = useMutation({
    mutationFn: async (variantId: string) => {
      if (!campaignId) throw new Error("No campaign loaded.");
      return selectResponseVariant(campaignId, { variantId });
    },
    onMutate: () => {
      setWriterControlError(null);
    },
    onSuccess: refreshCampaignState,
    onError: (error) => {
      setWriterControlError(error.message);
    }
  });

  const branchMutation = useMutation({
    mutationFn: async () => {
      if (!campaignId) throw new Error("No campaign loaded.");
      return branchConversation(campaignId);
    },
    onSuccess: refreshCampaignState
  });

  useEffect(() => {
    const nextLength = transcriptEntries.length;
    const prevLength = previousLengthRef.current;
    const behavior: ScrollBehavior = nextLength > prevLength ? "smooth" : "auto";
    endRef.current?.scrollIntoView({ behavior, block: "end" });
    previousLengthRef.current = nextLength;
  }, [transcriptEntries, isAwaitingNarrationToken]);

  const lastUserMessage = [...transcriptEntries].reverse().find((entry) => entry.role === "user") ?? null;
  const lastAssistantMessage =
    [...transcriptEntries].reverse().find((entry) => isAssistantRole(entry.role)) ?? null;

  return (
    <section className={`ell-panel min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-6 ${isTurnProcessing ? "animate-pulse-soft" : ""}`}>
      <div className="mb-3 flex items-center justify-end">
        <button
          type="button"
          onClick={() => branchMutation.mutate()}
          disabled={branchMutation.isPending}
          className="rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#C8C0B2] disabled:opacity-60"
        >
          Branch
        </button>
      </div>

      {writerControlError ? <p className="mb-3 text-xs text-[#E2A8AD]">{writerControlError}</p> : null}

      {isGameOver ? (
        <article className="mb-3 rounded-lg border border-[#8F232B] bg-[#2B1316]/60 p-4">
          <p className="ell-title text-sm text-[#E2A8AD]">
            Your journey has ended. Load a campaign to continue.
          </p>
        </article>
      ) : null}

      {transcriptEntries.length === 0 ? (
        <article className="rounded-lg border border-[#2A3140] bg-[#141820] p-4">
          <p className="ell-title mb-2 text-sm">Welcome</p>
          <p className="ell-prose text-base leading-relaxed">
            The air is still. Take your first action to begin this campaign.
          </p>
        </article>
      ) : null}

      <div className="space-y-3">
        {transcriptEntries.map((entry) => {
          const style = roleStyle(entry.role);
          const roleLabel =
            entry.role === "char"
              ? (entry.speakerId
                  ? companionNameByNpcId.get(entry.speakerId)
                  : undefined) ??
                threadCharacter?.name ??
                style.label
              : style.label;

          const isLatestUserMessage = lastUserMessage?.id === entry.id;
          const isLatestAssistantMessage = lastAssistantMessage?.id === entry.id;
          const metadata = parseMessageMetadata(entry.metadataJson);
          const variantGroup = metadata?.writerVariantGroup;
          const currentVariantIndex = variantGroup ? selectedVariantIndex(variantGroup) : -1;
          const variantCount = variantGroup?.variants.length ?? 0;
          const showTypingIndicator =
            isTurnProcessing &&
            isAwaitingNarrationToken &&
            streamingAssistantMessageId === entry.id &&
            isAssistantRole(entry.role) &&
            entry.content.trim().length === 0;

          return (
            <div key={entry.id} className={`flex ${style.wrapper}`}>
              <article className={`w-full max-w-[85%] rounded-lg border p-3 ${style.border} ${style.bg}`}>
                <div className="mb-1 flex items-center justify-between gap-3">
                  <p className={`text-[10px] uppercase tracking-[0.16em] ${style.roleColor}`}>{roleLabel}</p>
                  {entry.turnNumber !== null ? <p className="text-[10px] text-[#6E7A8E]">Turn {entry.turnNumber}</p> : null}
                </div>

                {showTypingIndicator ? (
                  <div className="inline-flex items-center gap-1.5 py-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#8E877B] animate-pulse" style={{ animationDelay: "0ms" }} />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#8E877B] animate-pulse" style={{ animationDelay: "160ms" }} />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#8E877B] animate-pulse" style={{ animationDelay: "320ms" }} />
                  </div>
                ) : (
                  <p className={`text-sm whitespace-pre-wrap ${style.contentColor}`} style={{ lineHeight: 1.7 }}>
                    {entry.content}
                  </p>
                )}

                {isLatestUserMessage ? (
                  <div className="mt-3 border-t border-[#2A3140] pt-2">
                    {editingUserMessageId === entry.id ? (
                      <div className="space-y-2">
                        <textarea
                          value={editedUserContent}
                          onChange={(event) => setEditedUserContent(event.target.value)}
                          rows={3}
                          className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const nextContent = editedUserContent.trim();
                              if (!nextContent) {
                                setWriterControlError("Edited message cannot be empty.");
                                return;
                              }
                              editMutation.mutate(nextContent);
                            }}
                            disabled={editMutation.isPending}
                            className="rounded border border-[#5A4A2A] bg-[#1A1F28] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#E3C98B] disabled:opacity-60"
                          >
                            {editMutation.isPending ? "Regenerating..." : "Save + Regen"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingUserMessageId(null);
                              setEditedUserContent("");
                              setWriterControlError(null);
                            }}
                            disabled={editMutation.isPending}
                            className="rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#C8C0B2] disabled:opacity-60"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setWriterControlError(null);
                          setEditingUserMessageId(entry.id);
                          setEditedUserContent(entry.content);
                        }}
                        className="rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#C8C0B2]"
                      >
                        Edit + Regen
                      </button>
                    )}
                  </div>
                ) : null}

                {isLatestAssistantMessage ? (
                  <div className="mt-3 border-t border-[#2A3140] pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => retryMutation.mutate()}
                        disabled={retryMutation.isPending}
                        className="rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#C8C0B2] disabled:opacity-60"
                      >
                        {retryMutation.isPending ? "Regenerating..." : "Retry"}
                      </button>

                      {variantGroup && variantCount > 1 ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const prevIndex = (currentVariantIndex - 1 + variantCount) % variantCount;
                              const target = variantGroup.variants[prevIndex];
                              if (target) {
                                selectVariantMutation.mutate(target.id);
                              }
                            }}
                            disabled={selectVariantMutation.isPending}
                            className="rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#C8C0B2] disabled:opacity-60"
                          >
                            Prev
                          </button>
                          <p className="text-[10px] uppercase tracking-[0.12em] text-[#8E877B]">
                            Variant {currentVariantIndex + 1}/{variantCount}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              const nextIndex = (currentVariantIndex + 1) % variantCount;
                              const target = variantGroup.variants[nextIndex];
                              if (target) {
                                selectVariantMutation.mutate(target.id);
                              }
                            }}
                            disabled={selectVariantMutation.isPending}
                            className="rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#C8C0B2] disabled:opacity-60"
                          >
                            Next
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </article>
            </div>
          );
        })}
      </div>

      <div ref={endRef} />
    </section>
  );
}
