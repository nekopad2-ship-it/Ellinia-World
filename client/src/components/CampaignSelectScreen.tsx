import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CampaignListItem, CreateCampaignBody } from "./api";
import {
  createCampaign,
  deleteCampaign,
  getCampaignState,
  getCampaigns,
  getCharacterCards,
  getPersonaProfiles,
  getPromptPresets,
  toggleCampaignStar
} from "./api";
import { useGameStore } from "./gameStore";

const initialForm: CreateCampaignBody = {
  name: "",
  characterCardId: "",
  personaId: null,
  activePresetId: null
};

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

export function CampaignSelectScreen() {
  const queryClient = useQueryClient();
  const enterGame = useGameStore((state) => state.enterGame);
  const [form, setForm] = useState<CreateCampaignBody>(initialForm);
  const [deletingCampaign, setDeletingCampaign] = useState<CampaignListItem | null>(null);

  const campaignsQuery = useQuery({
    queryKey: ["campaigns"],
    queryFn: getCampaigns
  });
  const characterCardsQuery = useQuery({
    queryKey: ["character-cards"],
    queryFn: getCharacterCards
  });
  const personasQuery = useQuery({
    queryKey: ["personas"],
    queryFn: getPersonaProfiles
  });
  const presetsQuery = useQuery({
    queryKey: ["settings", "prompt-presets"],
    queryFn: getPromptPresets
  });

  const loadMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      const state = await queryClient.fetchQuery({
        queryKey: ["campaign", campaignId],
        queryFn: () => getCampaignState(campaignId)
      });
      return { campaignId, state };
    },
    onSuccess: ({ campaignId, state }) => {
      enterGame(campaignId, state);
    }
  });

  const createMutation = useMutation({
    mutationFn: async (payload: CreateCampaignBody) => {
      const created = await createCampaign(payload);
      const state = await queryClient.fetchQuery({
        queryKey: ["campaign", created.id],
        queryFn: () => getCampaignState(created.id)
      });
      return { campaignId: created.id, state };
    },
    onSuccess: ({ campaignId, state }) => {
      queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      enterGame(campaignId, state);
    }
  });

  const starMutation = useMutation({
    mutationFn: async (args: { campaignId: string; starred: boolean }) => {
      await toggleCampaignStar(args.campaignId, args.starred);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      await deleteCampaign(campaignId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      setDeletingCampaign(null);
    }
  });

  const displayedCampaigns = useMemo(() => {
    const all = campaignsQuery.data ?? [];
    const starred = all.filter((campaign) => campaign.starred);
    const unstarred = all.filter((campaign) => !campaign.starred);
    return [...starred, ...unstarred];
  }, [campaignsQuery.data]);

  const canCreate = form.name.trim().length > 0 && form.characterCardId.trim().length > 0;

  return (
    <main className="min-h-screen bg-[#06080d] px-8 py-8 text-[#f4efe5]">
      <div className="mx-auto max-w-[1500px] space-y-8">
        <header className="rounded-[28px] border border-[#233047] bg-[linear-gradient(180deg,rgba(9,13,22,0.95),rgba(10,14,22,0.72))] px-10 py-10 shadow-[0_30px_80px_rgba(0,0,0,0.45)]">
          <a
            href="/settings"
            className="float-right rounded-full border border-[#324158] bg-[#101722] px-4 py-2 text-sm text-[#c4cbd7] transition hover:border-[#705a2e] hover:text-[#f0e2bc]"
          >
            Settings
          </a>
          <p className="text-[11px] uppercase tracking-[0.42em] text-[#a98d54]">Character Threads</p>
          <h1 className="mt-3 font-serif text-6xl tracking-[0.12em] text-[#e6c985]">ELLINIA</h1>
          <p className="mt-4 max-w-[720px] text-base leading-7 text-[#c3b9a8]">
            Campaigns are now character-centric chat threads: pick a character, optionally attach a
            persona and preset, then continue the conversation.
          </p>
        </header>

        <section className="grid gap-8 xl:grid-cols-[1.2fr_0.8fr]">
          <article className="rounded-[24px] border border-[#223044] bg-[linear-gradient(180deg,rgba(9,13,22,0.94),rgba(10,14,21,0.78))] p-6">
            <h2 className="font-serif text-3xl text-[#ecd8a0]">Character Threads</h2>
            <p className="mt-2 text-sm text-[#94a0b1]">
              Reopen a thread with its bound character and persona context.
            </p>

            <div className="mt-5 space-y-3">
              {campaignsQuery.isLoading ? <p className="text-[#8E877B]">Loading campaigns...</p> : null}
              {campaignsQuery.error ? <p className="text-[#E2A8AD]">Failed to load campaigns.</p> : null}

              {displayedCampaigns.map((campaign) => (
                <div
                  key={campaign.id}
                  className="rounded-[18px] border border-[#263447] bg-[linear-gradient(180deg,rgba(16,22,33,0.98),rgba(12,17,27,0.94))] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-lg font-semibold text-[#f6f2e9]">{campaign.name}</h3>
                      <p className="mt-1 text-xs text-[#8f9bab]">
                        Character: {campaign.characterName ?? "Not set"}
                      </p>
                      <p className="text-xs text-[#8f9bab]">
                        Persona: {campaign.personaName ?? "No persona"}
                      </p>
                      <p className="text-xs text-[#8f9bab]">
                        Preset: {campaign.presetName ?? "Default"}
                      </p>
                      <p className="mt-1 text-[11px] text-[#69758a]">
                        Updated: {formatDate(campaign.updatedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          starMutation.mutate({
                            campaignId: campaign.id,
                            starred: !Boolean(campaign.starred)
                          })
                        }
                        className="rounded border border-[#2c394d] bg-[#111826] px-2 py-1 text-xs text-[#c4cbd7]"
                      >
                        {campaign.starred ? "Unstar" : "Star"}
                      </button>
                      <button
                        onClick={() => setDeletingCampaign(campaign)}
                        className="rounded border border-[#6a3340] bg-[#111826] px-2 py-1 text-xs text-[#f2b5c0]"
                      >
                        Delete
                      </button>
                      <button
                        onClick={() => loadMutation.mutate(campaign.id)}
                        className="rounded border border-[#766338] bg-[linear-gradient(180deg,#69552f,#4f3d1d)] px-4 py-1.5 text-xs font-semibold text-[#f7eed8]"
                      >
                        Continue
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </article>

          <article className="rounded-[24px] border border-[#223044] bg-[linear-gradient(180deg,rgba(9,13,22,0.94),rgba(10,14,21,0.78))] p-6">
            <h2 className="font-serif text-3xl text-[#ecd8a0]">New Thread</h2>
            <p className="mt-2 text-sm text-[#94a0b1]">
              Create a campaign as a conversation thread with one selected character.
            </p>

            <div className="mt-5 space-y-4">
              <label className="block">
                <p className="mb-2 text-[11px] uppercase tracking-[0.24em] text-[#8e7750]">Thread Name</p>
                <input
                  value={form.name}
                  onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder="Dusk at Henesys"
                  className="w-full rounded-[12px] border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm text-[#f3ede1]"
                />
              </label>

              <label className="block">
                <p className="mb-2 text-[11px] uppercase tracking-[0.24em] text-[#8e7750]">Character (Required)</p>
                <select
                  value={form.characterCardId}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, characterCardId: event.target.value }))
                  }
                  className="w-full rounded-[12px] border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm text-[#f3ede1]"
                >
                  <option value="">Select character...</option>
                  {(characterCardsQuery.data ?? []).map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <p className="mb-2 text-[11px] uppercase tracking-[0.24em] text-[#8e7750]">Persona (Optional)</p>
                <select
                  value={form.personaId ?? ""}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      personaId: event.target.value.trim() ? event.target.value : null
                    }))
                  }
                  className="w-full rounded-[12px] border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm text-[#f3ede1]"
                >
                  <option value="">No persona</option>
                  {(personasQuery.data ?? []).map((persona) => (
                    <option key={persona.id} value={persona.id}>
                      {persona.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <p className="mb-2 text-[11px] uppercase tracking-[0.24em] text-[#8e7750]">Prompt Preset (Optional)</p>
                <select
                  value={form.activePresetId ?? ""}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      activePresetId: event.target.value.trim() ? event.target.value : null
                    }))
                  }
                  className="w-full rounded-[12px] border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm text-[#f3ede1]"
                >
                  <option value="">Default preset</option>
                  {(presetsQuery.data ?? []).map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.is_default ? `${preset.name} (Default)` : preset.name}
                    </option>
                  ))}
                </select>
              </label>

              <button
                onClick={() => createMutation.mutate(form)}
                disabled={!canCreate || createMutation.isPending}
                className="rounded border border-[#766338] bg-[linear-gradient(180deg,#69552f,#4f3d1d)] px-4 py-2 text-sm font-semibold text-[#f7eed8] disabled:opacity-60"
              >
                {createMutation.isPending ? "Creating..." : "Create Character Thread"}
              </button>
            </div>
          </article>
        </section>
      </div>

      {deletingCampaign ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-md rounded-[16px] border border-[#2c394d] bg-[#101722] p-6">
            <p className="text-sm text-[#f4efe5]">
              Delete thread <span className="font-semibold">{deletingCampaign.name}</span>?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setDeletingCampaign(null)}
                className="rounded border border-[#2c394d] bg-[#111826] px-3 py-1.5 text-xs text-[#c4cbd7]"
              >
                Cancel
              </button>
              <button
                onClick={() => deleteMutation.mutate(deletingCampaign.id)}
                className="rounded border border-[#6a3340] bg-[#2b1316] px-3 py-1.5 text-xs text-[#f2b5c0]"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
