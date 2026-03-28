import type { ChatMessageMetadata, WriterVariantGroup } from "@ellinia/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  branchConversation,
  createCharacterCard,
  deleteCharacterCard,
  editLastResponse,
  getCampaignState,
  getCharacterCards,
  getClasses,
  retryLastResponse,
  selectResponseVariant,
  setActiveCharacter,
  updateCharacterCard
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

function toSafeString(value: unknown): string {
  return String(value ?? "");
}

function normalizeExampleMessagesInput(value: unknown): string {
  return toSafeString(value);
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
  const containerRef = useRef<HTMLDivElement>(null);
  const previousLengthRef = useRef(0);
  const activeCharacter = campaignState?.activeCharacter?.characterCard ?? null;
  const [isCreateCharacterModalOpen, setIsCreateCharacterModalOpen] = useState(false);
  const [isEditCharacterModalOpen, setIsEditCharacterModalOpen] = useState(false);
  const [createCharacterForm, setCreateCharacterForm] = useState({
    name: "",
    personality: "",
    description: "",
    scenario: "",
    backstory: "",
    classId: "",
    first_message: "",
    example_messages: ""
  });
  const [editingCharacterCardId, setEditingCharacterCardId] = useState<string | null>(null);
  const [editCharacterForm, setEditCharacterForm] = useState({
    name: "",
    personality: "",
    description: "",
    scenario: "",
    backstory: "",
    classId: "",
    first_message: "",
    example_messages: ""
  });
  const [characterManagerError, setCharacterManagerError] = useState<string | null>(null);
  const [writerControlError, setWriterControlError] = useState<string | null>(null);
  const [editingUserMessageId, setEditingUserMessageId] = useState<string | null>(null);
  const [editedUserContent, setEditedUserContent] = useState("");

  const characterCardsQuery = useQuery({
    queryKey: ["character-cards"],
    queryFn: getCharacterCards,
    enabled: Boolean(campaignId)
  });
  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: getClasses,
    enabled: Boolean(campaignId)
  });
  const characterNameById = new Map(
    (characterCardsQuery.data ?? []).map((card) => [card.id, card.name] as const)
  );
  const classNameById = new Map((classesQuery.data ?? []).map((classRow) => [classRow.id, classRow.name]));
  const companionNameByNpcId = new Map(
    (campaignState?.companionTemplates ?? []).map((companion) => [companion.id, companion.name] as const)
  );
  const openCreateCharacterModal = () => {
    setCharacterManagerError(null);
    setCreateCharacterForm({
      name: "",
      personality: "",
      description: "",
      scenario: "",
      backstory: "",
      classId: "",
      first_message: "",
      example_messages: ""
    });
    setIsCreateCharacterModalOpen(true);
  };

  const closeCreateCharacterModal = () => {
    setIsCreateCharacterModalOpen(false);
  };

  const openEditActiveCharacterModal = () => {
    if (!activeCharacter) return;
    setCharacterManagerError(null);
    setEditingCharacterCardId(activeCharacter.id);
    setEditCharacterForm({
      name: toSafeString(activeCharacter.name),
      personality: toSafeString(activeCharacter.personality),
      description: toSafeString(activeCharacter.description),
      scenario: toSafeString(activeCharacter.scenario),
      backstory: toSafeString(activeCharacter.backstory),
      classId: toSafeString(activeCharacter.classId),
      first_message: toSafeString(activeCharacter.first_message),
      example_messages: normalizeExampleMessagesInput(activeCharacter.example_messages)
    });
    setIsEditCharacterModalOpen(true);
  };

  const closeEditCharacterModal = () => {
    setIsEditCharacterModalOpen(false);
    setEditingCharacterCardId(null);
  };

  const refreshCampaignState = async () => {
    if (!campaignId) return;
    await queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] });
    const refreshedState = await queryClient.fetchQuery({
      queryKey: ["campaign", campaignId],
      queryFn: () => getCampaignState(campaignId)
    });
    updateCampaignState(refreshedState);
  };

  const setActiveCharacterMutation = useMutation({
    mutationFn: async (characterCardId: string | null) => {
      if (!campaignId) throw new Error("No campaign loaded.");
      return setActiveCharacter(campaignId, { characterCardId });
    },
    onSuccess: refreshCampaignState
  });
  const createCharacterCardMutation = useMutation({
    mutationFn: async () => {
      const name = toSafeString(createCharacterForm.name).trim();
      const personality = toSafeString(createCharacterForm.personality).trim();
      const description = toSafeString(createCharacterForm.description).trim();
      const scenario = toSafeString(createCharacterForm.scenario).trim();
      const backstory = toSafeString(createCharacterForm.backstory).trim();
      const classId = toSafeString(createCharacterForm.classId).trim();
      if (!name) throw new Error("Name is required.");
      if (!personality) throw new Error("Personality is required.");
      if (!description) throw new Error("Description is required.");
      if (!scenario) throw new Error("Scenario is required.");
      if (!backstory) throw new Error("Backstory is required.");
      if (!classId) throw new Error("Class is required.");

      return createCharacterCard({
        name,
        personality,
        description,
        scenario,
        backstory,
        classId,
        first_message: toSafeString(createCharacterForm.first_message),
        example_messages: normalizeExampleMessagesInput(createCharacterForm.example_messages)
      });
    },
    onSuccess: async () => {
      setCharacterManagerError(null);
      closeCreateCharacterModal();
      await queryClient.invalidateQueries({ queryKey: ["character-cards"] });
      await refreshCampaignState();
    },
    onError: (error) => {
      setCharacterManagerError(error.message);
    }
  });
  const deleteCharacterCardMutation = useMutation({
    mutationFn: async (cardId: string) => deleteCharacterCard(cardId),
    onSuccess: async (response, cardId) => {
      setCharacterManagerError(null);
      if (editingCharacterCardId === cardId) {
        closeEditCharacterModal();
      }
      await queryClient.invalidateQueries({ queryKey: ["character-cards"] });
      if (campaignId && (response.clearedActiveCampaignIds.includes(campaignId) || activeCharacter?.id === cardId)) {
        await refreshCampaignState();
      }
    },
    onError: (error) => {
      setCharacterManagerError(error.message);
    }
  });
  const updateCharacterCardMutation = useMutation({
    mutationFn: async () => {
      if (!editingCharacterCardId) throw new Error("No character card selected for editing.");
      const name = toSafeString(editCharacterForm.name).trim();
      const personality = toSafeString(editCharacterForm.personality).trim();
      const description = toSafeString(editCharacterForm.description).trim();
      const scenario = toSafeString(editCharacterForm.scenario).trim();
      const backstory = toSafeString(editCharacterForm.backstory).trim();
      const classId = toSafeString(editCharacterForm.classId).trim();
      if (!name) throw new Error("name is required.");
      if (!personality) throw new Error("personality is required.");
      if (!description) throw new Error("description is required.");
      if (!scenario) throw new Error("scenario is required.");
      if (!backstory) throw new Error("backstory is required.");
      if (!classId) throw new Error("classId is required.");

      return updateCharacterCard(editingCharacterCardId, {
        name,
        personality,
        description,
        scenario,
        backstory,
        classId,
        first_message: toSafeString(editCharacterForm.first_message),
        example_messages: normalizeExampleMessagesInput(editCharacterForm.example_messages)
      });
    },
    onSuccess: async () => {
      setCharacterManagerError(null);
      closeEditCharacterModal();
      await queryClient.invalidateQueries({ queryKey: ["character-cards"] });
      await refreshCampaignState();
    },
    onError: (error) => {
      setCharacterManagerError(error.message);
    }
  });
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
    const container = containerRef.current;
    if (!container) return;
    const hadEntries = previousLengthRef.current;
    if (transcriptEntries.length > hadEntries && hadEntries > 0) {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    } else {
      container.scrollTop = container.scrollHeight;
    }
    previousLengthRef.current = transcriptEntries.length;
  }, [transcriptEntries]);

  const lastUserMessage = [...transcriptEntries].reverse().find((entry) => entry.role === "user") ?? null;
  const lastAssistantMessage =
    [...transcriptEntries].reverse().find((entry) => isAssistantRole(entry.role)) ?? null;

  return (
    <section
      ref={containerRef}
      className={`ell-panel min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-6 ${isTurnProcessing ? "animate-pulse-soft" : ""}`}
    >
      <article className="mb-4 rounded-lg border border-[#2A3140] bg-[#11151D] p-3">
        <p className="ell-kicker mb-2">ACTIVE CHARACTER</p>
        <div className="flex items-center gap-3">
          <select
            value={activeCharacter?.id ?? ""}
            onChange={(event) =>
              setActiveCharacterMutation.mutate(event.target.value.trim() ? event.target.value : null)
            }
            disabled={setActiveCharacterMutation.isPending || characterCardsQuery.isLoading}
            className="w-full max-w-[320px] rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-sm text-[#F2EEE6] disabled:opacity-60"
          >
            <option value="">Narrator Only</option>
            {(characterCardsQuery.data ?? []).map((card) => (
              <option key={card.id} value={card.id}>
                {card.name}
              </option>
            ))}
          </select>
          <p className="text-xs text-[#8E877B]">
            {activeCharacter ? `Current: ${activeCharacter.name}` : "Current: Narrator"}
          </p>
        </div>
        {activeCharacter ? (
          <p className="mt-2 text-xs italic text-[#C8C0B2]">{activeCharacter.personality}</p>
        ) : null}
        {characterCardsQuery.error ? (
          <p className="mt-2 text-xs text-[#E2A8AD]">Could not load character cards.</p>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateCharacterModal}
            title="Create new character card"
            className="flex h-7 w-7 items-center justify-center rounded border border-[#5A4A2A] bg-[#1A1F28] text-sm text-[#E3C98B] transition hover:brightness-110"
          >
            +
          </button>
          <span
            className="inline-block"
            title={activeCharacter ? "Edit active character" : "Set an active character to edit"}
          >
            <button
              type="button"
              onClick={openEditActiveCharacterModal}
              disabled={!activeCharacter || updateCharacterCardMutation.isPending}
              className="rounded border border-[#2A3B4A] bg-[#10202A] px-2 py-1 text-[10px] uppercase tracking-[0.1em] text-[#A9CCDD] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Edit Active Character
            </button>
          </span>
        </div>

        <div className="mt-3 rounded border border-[#2A3140] bg-[#0F131A] p-3">
          <p className="mb-2 text-[10px] uppercase tracking-[0.14em] text-[#8E877B]">
            Existing Character Cards
          </p>
          <div className="space-y-2">
            {(characterCardsQuery.data ?? []).map((card) => (
              <div
                key={card.id}
                className="flex items-center justify-between gap-2 rounded border border-[#2A3140] bg-[#111722] px-2 py-1.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs text-[#F2EEE6]">{card.name}</p>
                  <p className="text-[10px] text-[#8E877B]">
                    {classNameById.get(card.classId) ?? card.classId}
                    {activeCharacter?.id === card.id ? " (Active)" : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveCharacterMutation.mutate(card.id)}
                    disabled={setActiveCharacterMutation.isPending}
                    className="rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-[10px] uppercase tracking-[0.1em] text-[#C8C0B2] disabled:opacity-60"
                  >
                    Set
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const confirmed = window.confirm(
                        activeCharacter?.id === card.id
                          ? "Delete this active character card? Active character will be cleared."
                          : "Delete this character card?"
                      );
                      if (!confirmed) return;
                      deleteCharacterCardMutation.mutate(card.id);
                    }}
                    disabled={deleteCharacterCardMutation.isPending}
                    className="rounded border border-[#6A3340] bg-[#2B1316] px-2 py-1 text-[10px] uppercase tracking-[0.1em] text-[#E2A8AD] disabled:opacity-60"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
          {characterManagerError ? (
            <p className="mt-2 text-xs text-[#E2A8AD]">{characterManagerError}</p>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => branchMutation.mutate()}
            disabled={branchMutation.isPending}
            className="rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#C8C0B2] disabled:opacity-60"
          >
            Branch
          </button>
        </div>
        {writerControlError ? <p className="mt-2 text-xs text-[#E2A8AD]">{writerControlError}</p> : null}
      </article>

      {isCreateCharacterModalOpen ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4 py-6">
          <div className="w-full max-w-3xl rounded border border-[#2A3140] bg-[#0F131A] p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[#8E877B]">
                Create Character Card
              </p>
              <button
                type="button"
                onClick={closeCreateCharacterModal}
                disabled={createCharacterCardMutation.isPending}
                className="rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#C8C0B2] disabled:opacity-60"
              >
                Close
              </button>
            </div>
            <div className="space-y-2">
              <input
                value={createCharacterForm.name}
                onChange={(event) =>
                  setCreateCharacterForm((prev) => ({ ...prev, name: event.target.value }))
                }
                placeholder="name"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <select
                value={createCharacterForm.classId}
                onChange={(event) =>
                  setCreateCharacterForm((prev) => ({ ...prev, classId: event.target.value }))
                }
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              >
                <option value="">classId</option>
                {(classesQuery.data ?? []).map((classRow) => (
                  <option key={classRow.id} value={classRow.id}>
                    {classRow.name}
                  </option>
                ))}
              </select>
              <textarea
                value={createCharacterForm.personality}
                onChange={(event) =>
                  setCreateCharacterForm((prev) => ({ ...prev, personality: event.target.value }))
                }
                rows={3}
                placeholder="personality"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <textarea
                value={createCharacterForm.description}
                onChange={(event) =>
                  setCreateCharacterForm((prev) => ({ ...prev, description: event.target.value }))
                }
                rows={3}
                placeholder="description"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <textarea
                value={createCharacterForm.scenario}
                onChange={(event) =>
                  setCreateCharacterForm((prev) => ({ ...prev, scenario: event.target.value }))
                }
                rows={3}
                placeholder="scenario"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <textarea
                value={createCharacterForm.backstory}
                onChange={(event) =>
                  setCreateCharacterForm((prev) => ({ ...prev, backstory: event.target.value }))
                }
                rows={3}
                placeholder="backstory"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <textarea
                value={createCharacterForm.first_message}
                onChange={(event) =>
                  setCreateCharacterForm((prev) => ({ ...prev, first_message: event.target.value }))
                }
                rows={3}
                placeholder="first_message"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <textarea
                value={createCharacterForm.example_messages}
                onChange={(event) =>
                  setCreateCharacterForm((prev) => ({
                    ...prev,
                    example_messages: event.target.value
                  }))
                }
                rows={6}
                placeholder="example_messages"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 font-mono text-xs text-[#F2EEE6]"
              />
              <p className="text-[10px] text-[#8E877B]">
                Use `role: content` per line. Example:
              </p>
              <p className="whitespace-pre-wrap text-[10px] text-[#8E877B]">
                {`char: Hello, what brings you here?
user: Just passing through.
char: You'd best keep moving then.`}
              </p>
              <p className="text-[10px] text-[#8E877B]">
                Lines without `role:` are saved as role `char`.
              </p>
              {characterManagerError ? (
                <p className="text-xs text-[#E2A8AD]">{characterManagerError}</p>
              ) : null}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => createCharacterCardMutation.mutate()}
                  disabled={createCharacterCardMutation.isPending}
                  className="rounded border border-[#5A4A2A] bg-[#1A1F28] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#E3C98B] disabled:opacity-60"
                >
                  {createCharacterCardMutation.isPending ? "Creating..." : "Create Character"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {isEditCharacterModalOpen ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4 py-6">
          <div className="w-full max-w-3xl rounded border border-[#2A3140] bg-[#0F131A] p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[#8E877B]">
                Edit Active Character
              </p>
              <button
                type="button"
                onClick={closeEditCharacterModal}
                disabled={updateCharacterCardMutation.isPending}
                className="rounded border border-[#2A3140] bg-[#141820] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#C8C0B2] disabled:opacity-60"
              >
                Close
              </button>
            </div>
            <div className="space-y-2">
              <input
                value={editCharacterForm.name}
                onChange={(event) =>
                  setEditCharacterForm((prev) => ({ ...prev, name: event.target.value }))
                }
                placeholder="name"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <select
                value={editCharacterForm.classId}
                onChange={(event) =>
                  setEditCharacterForm((prev) => ({ ...prev, classId: event.target.value }))
                }
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              >
                <option value="">classId</option>
                {(classesQuery.data ?? []).map((classRow) => (
                  <option key={classRow.id} value={classRow.id}>
                    {classRow.name}
                  </option>
                ))}
              </select>
              <textarea
                value={editCharacterForm.personality}
                onChange={(event) =>
                  setEditCharacterForm((prev) => ({ ...prev, personality: event.target.value }))
                }
                rows={3}
                placeholder="personality"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <textarea
                value={editCharacterForm.description}
                onChange={(event) =>
                  setEditCharacterForm((prev) => ({ ...prev, description: event.target.value }))
                }
                rows={3}
                placeholder="description"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <textarea
                value={editCharacterForm.scenario}
                onChange={(event) =>
                  setEditCharacterForm((prev) => ({ ...prev, scenario: event.target.value }))
                }
                rows={3}
                placeholder="scenario"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <textarea
                value={editCharacterForm.backstory}
                onChange={(event) =>
                  setEditCharacterForm((prev) => ({ ...prev, backstory: event.target.value }))
                }
                rows={3}
                placeholder="backstory"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <textarea
                value={editCharacterForm.first_message}
                onChange={(event) =>
                  setEditCharacterForm((prev) => ({ ...prev, first_message: event.target.value }))
                }
                rows={3}
                placeholder="first_message"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 text-xs text-[#F2EEE6]"
              />
              <textarea
                value={editCharacterForm.example_messages}
                onChange={(event) =>
                  setEditCharacterForm((prev) => ({
                    ...prev,
                    example_messages: event.target.value
                  }))
                }
                rows={6}
                placeholder="example_messages"
                className="w-full rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1.5 font-mono text-xs text-[#F2EEE6]"
              />
              <p className="text-[10px] text-[#8E877B]">
                Use `role: content` per line. Example:
              </p>
              <p className="whitespace-pre-wrap text-[10px] text-[#8E877B]">
                {`char: Hello, what brings you here?
user: Just passing through.
char: You'd best keep moving then.`}
              </p>
              <p className="text-[10px] text-[#8E877B]">
                Lines without `role:` are saved as role `char`.
              </p>
              {characterManagerError ? (
                <p className="text-xs text-[#E2A8AD]">{characterManagerError}</p>
              ) : null}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => updateCharacterCardMutation.mutate()}
                  disabled={updateCharacterCardMutation.isPending}
                  className="rounded border border-[#5A4A2A] bg-[#1A1F28] px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#E3C98B] disabled:opacity-60"
                >
                  {updateCharacterCardMutation.isPending ? "Saving..." : "Save Edit"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {isGameOver ? (
        <article className="rounded-lg border border-[#8F232B] bg-[#2B1316]/60 p-4">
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
                  ? characterNameById.get(entry.speakerId) ?? companionNameByNpcId.get(entry.speakerId)
                  : undefined) ??
                activeCharacter?.name ??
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
                  <p className={`text-[10px] uppercase tracking-[0.16em] ${style.roleColor}`}>
                    {roleLabel}
                  </p>
                  {entry.turnNumber !== null ? (
                    <p className="text-[10px] text-[#6E7A8E]">Turn {entry.turnNumber}</p>
                  ) : null}
                </div>
                {showTypingIndicator ? (
                  <div className="inline-flex items-center gap-1.5 py-1">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#8E877B] animate-pulse"
                      style={{ animationDelay: "0ms" }}
                    />
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#8E877B] animate-pulse"
                      style={{ animationDelay: "160ms" }}
                    />
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#8E877B] animate-pulse"
                      style={{ animationDelay: "320ms" }}
                    />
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
                              const prevIndex =
                                (currentVariantIndex - 1 + variantCount) % variantCount;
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
    </section>
  );
}
