import { FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreateCampaignBody } from "./api";
import { createCampaign, getCampaignState, getCampaigns, getClasses } from "./api";
import { useGameStore } from "./gameStore";

const initialForm: CreateCampaignBody = {
  name: "",
  playerName: "",
  className: "",
  personality: "",
  description: "",
  scenario: "",
  backstory: ""
};

export function CampaignSelectScreen() {
  const queryClient = useQueryClient();
  const enterGame = useGameStore((state) => state.enterGame);
  const [form, setForm] = useState<CreateCampaignBody>(initialForm);

  const campaignsQuery = useQuery({
    queryKey: ["campaigns"],
    queryFn: getCampaigns
  });

  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: getClasses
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

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    createMutation.mutate(form);
  };

  return (
    <main className="min-h-screen bg-[#0B0D12] p-4 text-[#F2EEE6]">
      <div className="mx-auto grid max-w-[1400px] gap-4 lg:grid-cols-2">
        <section className="ell-panel-accent p-5">
          <h1 className="ell-title text-xl">Load Campaign</h1>
          <p className="ell-prose mb-4 text-base">Continue an existing save.</p>

          {campaignsQuery.isLoading ? <p className="text-[#8E877B]">Loading campaigns...</p> : null}
          {campaignsQuery.error ? (
            <p className="text-[#E2A8AD]">Failed to load campaigns.</p>
          ) : null}

          <div className="space-y-2">
            {(campaignsQuery.data ?? []).map((campaign) => (
              <div
                key={campaign.id}
                className="rounded-lg border border-[#2A3140] bg-[#141820] p-3"
              >
                <div className="mb-2">
                  <p className="font-medium text-[#F2EEE6]">{campaign.name}</p>
                  <p className="text-xs text-[#8E877B]">{campaign.createdAt}</p>
                </div>
                <button
                  type="button"
                  onClick={() => loadMutation.mutate(campaign.id)}
                  disabled={loadMutation.isPending}
                  className="ell-btn-primary px-3 py-1.5 text-sm font-semibold disabled:opacity-60"
                >
                  Load
                </button>
              </div>
            ))}

            {campaignsQuery.data && campaignsQuery.data.length === 0 ? (
              <p className="text-[#8E877B]">No campaigns yet.</p>
            ) : null}
          </div>
        </section>

        <section className="ell-panel p-5">
          <h2 className="ell-title text-xl">Create New Campaign</h2>
          <p className="ell-prose mb-4 text-base">Start a new adventure.</p>

          <form className="space-y-3" onSubmit={onSubmit}>
            <Field
              label="Campaign Name"
              value={form.name}
              onChange={(value) => setForm((prev) => ({ ...prev, name: value }))}
            />
            <Field
              label="Player Name"
              value={form.playerName}
              onChange={(value) => setForm((prev) => ({ ...prev, playerName: value }))}
            />

            <label className="block">
              <span className="mb-1 block text-sm text-[#C8C0B2]">Class</span>
              <select
                value={form.className}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    className: event.target.value
                  }))
                }
                className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-sm text-[#F2EEE6] focus:border-[#5A4A2A] focus:outline-none"
                required
              >
                <option value="">Select class...</option>
                {(classesQuery.data ?? []).map((classOption) => (
                  <option key={classOption.id} value={classOption.name}>
                    {classOption.name}
                  </option>
                ))}
              </select>
            </label>

            <Field
              label="Personality"
              value={form.personality}
              onChange={(value) => setForm((prev) => ({ ...prev, personality: value }))}
            />
            <Field
              label="Description"
              value={form.description}
              onChange={(value) => setForm((prev) => ({ ...prev, description: value }))}
            />
            <Field
              label="Scenario"
              value={form.scenario}
              onChange={(value) => setForm((prev) => ({ ...prev, scenario: value }))}
            />
            <Field
              label="Backstory"
              value={form.backstory}
              onChange={(value) => setForm((prev) => ({ ...prev, backstory: value }))}
            />

            <button
              type="submit"
              disabled={createMutation.isPending || classesQuery.isLoading}
              className="ell-btn-primary w-full px-4 py-2 text-sm font-semibold disabled:opacity-60"
            >
              {createMutation.isPending ? "Creating..." : "Create Campaign"}
            </button>

            {createMutation.error ? (
              <p className="text-sm text-[#E2A8AD]">{createMutation.error.message}</p>
            ) : null}
          </form>
        </section>
      </div>
    </main>
  );
}

function Field({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-[#C8C0B2]">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-md border border-[#2A3140] bg-[#141820] px-3 py-2 text-sm text-[#F2EEE6] focus:border-[#5A4A2A] focus:outline-none"
        required
      />
    </label>
  );
}
