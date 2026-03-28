import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CampaignListItem, CreateCampaignBody } from "./api";
import {
  createCampaign,
  deleteCampaign,
  getCampaignState,
  getCampaigns,
  getClasses,
  toggleCampaignStar,
  uploadPortrait
} from "./api";
import { useGameStore } from "./gameStore";

const initialForm: CreateCampaignBody = {
  name: "",
  playerName: "",
  className: "",
  personality: "Severe, observant, and difficult to unsettle.",
  description: "A traveler standing at the edge of a known road.",
  scenario: "The first chapter opens with light fading over unfamiliar ground.",
  backstory: "You learned too early that mercy and caution are different things."
};

const accentBars = [
  "from-amber-300/30 to-transparent",
  "from-sky-300/30 to-transparent",
  "from-violet-300/30 to-transparent",
  "from-rose-300/30 to-transparent"
];

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function Field({
  label,
  placeholder,
  value,
  onChange,
  isSelect,
  children
}: {
  label: string;
  placeholder?: string;
  value?: string;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  isSelect?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <label className="block">
      <p className="mb-2 text-[10px] uppercase tracking-[0.28em] text-[#8e7750]">{label}</p>
      {isSelect ? (
        children
      ) : (
        <input
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className="w-full rounded-[16px] border border-[#2a3648] bg-[#101722] px-4 py-3 text-sm text-[#f3ede1] placeholder:text-[#5f6b7d] shadow-[inset_0_1px_0_rgba(255,255,255,0.02)] outline-none focus:border-[#705a2e]"
        />
      )}
    </label>
  );
}

export function CampaignSelectScreen() {
  const previewImages = [
    "https://images.unsplash.com/photo-1511497584788-876760111969?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1448375240586-882707db888b?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1518562180175-34a163b1a9a6?q=80&w=1200&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1542273917363-3b1817f69a2d?q=80&w=1200&auto=format&fit=crop"
  ];
  const previewImage = useMemo(
    () => previewImages[Math.floor(Math.random() * previewImages.length)],
    []
  );

  const queryClient = useQueryClient();
  const enterGame = useGameStore((state) => state.enterGame);
  const [form, setForm] = useState<CreateCampaignBody>(initialForm);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [portraitFile, setPortraitFile] = useState<File | null>(null);
  const [portraitPreview, setPortraitPreview] = useState<string | null>(null);
  const [deletingCampaign, setDeletingCampaign] = useState<CampaignListItem | null>(null);
  const portraitInputRef = useRef<HTMLInputElement>(null);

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
      if (portraitFile) {
        await uploadPortrait(created.id, portraitFile);
      }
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
    const unstarred = all.filter((campaign) => !campaign.starred).slice(0, 5);
    return [...starred, ...unstarred];
  }, [campaignsQuery.data]);

  const handlePortraitSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setPortraitFile(file);
    setPortraitPreview(file ? URL.createObjectURL(file) : null);
  };

  const handleLoad = (campaignId: string) => {
    loadMutation.mutate(campaignId);
  };

  const handleToggleStar = (campaign: CampaignListItem) => {
    starMutation.mutate({
      campaignId: campaign.id,
      starred: !Boolean(campaign.starred)
    });
  };

  const handleDelete = (campaignId: string) => {
    deleteMutation.mutate(campaignId);
  };

  const handleCreate = () => {
    if (!form.name.trim() || !form.playerName.trim() || !form.className) return;
    createMutation.mutate(form);
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#06080d] text-[#f4efe5]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(35,49,79,0.32),transparent_28%),radial-gradient(circle_at_80%_20%,rgba(193,161,92,0.12),transparent_18%)]" />
      <div className="absolute inset-0 opacity-[0.08] bg-[linear-gradient(to_right,transparent_0,transparent_24%,rgba(201,170,103,0.12)_24.2%,transparent_24.4%,transparent_100%),linear-gradient(to_bottom,transparent_0,transparent_16%,rgba(86,103,141,0.12)_16.2%,transparent_16.4%,transparent_100%)]" />
      <div className="absolute inset-0 opacity-[0.06] [background-image:radial-gradient(rgba(255,255,255,0.35)_0.7px,transparent_0.7px)] [background-size:7px_7px]" />

      <div className="relative mx-auto max-w-[1500px] px-8 py-8">
        <header className="relative overflow-hidden rounded-[28px] border border-[#233047] bg-[linear-gradient(180deg,rgba(9,13,22,0.95),rgba(10,14,22,0.72))] px-10 py-10 shadow-[0_30px_80px_rgba(0,0,0,0.45)]">
          <div className="absolute inset-0 bg-[linear-gradient(90deg,transparent,rgba(212,178,105,0.05),transparent)]" />
          <div className="absolute left-0 top-0 h-px w-full bg-[linear-gradient(90deg,transparent,rgba(227,198,126,0.5),transparent)]" />
          <a
            href="/settings"
            className="absolute right-8 top-6 z-10 rounded-full border border-[#324158] bg-[#101722] px-4 py-2 text-sm text-[#c4cbd7] transition hover:border-[#705a2e] hover:text-[#f0e2bc]"
          >
            Settings
          </a>
          <div className="relative flex items-start justify-between gap-6">
            <div className="max-w-[780px]">
              <p className="text-[11px] uppercase tracking-[0.42em] text-[#a98d54]">Narrative Roleplaying Archive</p>
              <h1 className="mt-3 font-serif text-7xl leading-none tracking-[0.12em] text-[#e6c985]">ELLINIA</h1>
              <p className="mt-5 max-w-[620px] text-lg leading-8 text-[#c3b9a8]">
                Return to an unfinished line, reopen a sealed chapter, or begin a fresh descent.
              </p>
            </div>
            <div className="hidden w-[320px] shrink-0 rounded-[24px] border border-[#2a374b] bg-[linear-gradient(180deg,rgba(16,21,31,0.96),rgba(11,15,24,0.9))] p-4 xl:block">
              <p className="text-[10px] uppercase tracking-[0.28em] text-[#8e7750]">Preview</p>
              <div className="mt-3 overflow-hidden rounded-[18px] border border-[#2c3545] bg-[#0d121b]">
                <div
                  className="h-32"
                  style={{
                    backgroundImage: `linear-gradient(180deg, rgba(96,151,214,0.35), rgba(7,10,16,0.6)), url('${previewImage}')`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                    borderRadius: "18px 18px 0 0",
                    height: "128px"
                  }}
                />
                <div className="p-4">
                  <p className="text-[10px] uppercase tracking-[0.26em] text-[#8e7750]">First Threshold</p>
                  <h3 className="mt-2 font-serif text-xl text-[#f1eadb]">A Road at Dusk</h3>
                  <p className="mt-2 text-sm leading-6 text-[#9da6b3]">
                    The first scene opens at the edge of a known road, with just enough light left to regret turning back.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </header>

        <div className="mt-8 grid gap-8 xl:grid-cols-[1.15fr_0.85fr]">
          <section className="rounded-[30px] border border-[#223044] bg-[linear-gradient(180deg,rgba(9,13,22,0.94),rgba(10,14,21,0.78))] p-7 shadow-[0_30px_80px_rgba(0,0,0,0.38)]">
            <div className="flex items-end justify-between gap-6 border-b border-[#1d2838] pb-5">
              <div>
                <p className="text-[11px] uppercase tracking-[0.35em] text-[#a98d54]">Campaign Archive</p>
                <h2 className="mt-2 font-serif text-3xl tracking-[0.08em] text-[#ecd8a0]">Load Campaign</h2>
                <p className="mt-3 text-sm leading-6 text-[#94a0b1]">Resume a saved route, a held breath, or a chapter left unfinished.</p>
              </div>
              <button className="rounded-full border border-[#324158] bg-[#101722] px-4 py-2 text-sm text-[#c4cbd7] transition hover:border-[#705a2e] hover:text-[#f0e2bc]">
                View All
              </button>
            </div>

            <div className="mt-5 space-y-3">
              {campaignsQuery.isLoading ? <p className="text-[#8E877B]">Loading campaigns...</p> : null}
              {campaignsQuery.error ? <p className="text-[#E2A8AD]">Failed to load campaigns.</p> : null}

              {displayedCampaigns.map((campaign, index) => (
                <div
                  key={campaign.id}
                  className="group relative overflow-hidden rounded-[24px] border border-[#263447] bg-[linear-gradient(180deg,rgba(16,22,33,0.98),rgba(12,17,27,0.94))] p-5 transition duration-200 hover:-translate-y-[2px] hover:border-[#5b4a28] hover:shadow-[0_18px_40px_rgba(0,0,0,0.3)]"
                >
                  <div className={`absolute inset-y-0 left-0 w-1 bg-gradient-to-b ${accentBars[index % accentBars.length]}`} />
                  <div className="flex items-center gap-4">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#2c394d] bg-[linear-gradient(180deg,#182232,#111923)] text-sm font-semibold text-[#e8d8ae]">
                      {String(index + 1).padStart(2, "0")}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate text-lg font-semibold tracking-[0.02em] text-[#f6f2e9]">{campaign.name}</h3>
                        {campaign.starred ? (
                          <span className="rounded-full border border-[#5e4d2a] bg-[#18140d] px-2 py-0.5 text-[10px] uppercase tracking-[0.22em] text-[#e4c983]">
                            Starred
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#8f9bab]">
                        <span>{formatDate(campaign.createdAt)}</span>
                        <span className="text-[#536177]">•</span>
                        <span>{campaign.locationName ?? "Unknown"}</span>
                        <span className="text-[#536177]">•</span>
                        <span>Level {campaign.level ?? 1}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleToggleStar(campaign)}
                        className="h-10 w-10 rounded-full border border-[#2c394d] bg-[#111826] text-[#938a79] transition hover:border-[#6b592f] hover:text-[#ebcf8d]"
                      >
                        {campaign.starred ? "?" : "?"}
                      </button>
                      <button
                        onClick={() => setDeletingCampaign(campaign)}
                        className="h-10 w-10 rounded-full border border-[#2c394d] bg-[#111826] text-[#938a79] transition hover:border-[#6a3340] hover:text-[#f2b5c0]"
                      >
                        ?
                      </button>
                      <button
                        onClick={() => handleLoad(campaign.id)}
                        className="rounded-full border border-[#766338] bg-[linear-gradient(180deg,#69552f,#4f3d1d)] px-5 py-2.5 text-sm font-semibold text-[#f7eed8] shadow-[0_8px_18px_rgba(0,0,0,0.28)] transition hover:brightness-110"
                      >
                        Continue
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center justify-between rounded-[22px] border border-[#1f2b3a] bg-[#0b111970] px-5 py-4 text-sm text-[#7f8a99]">
              <span>Older campaigns can be archived or filtered later.</span>
              <span className="text-[#b8a277]">
                {(campaignsQuery.data ?? []).length} Active {(campaignsQuery.data ?? []).length === 1 ? "Entry" : "Entries"}
              </span>
            </div>
          </section>

          <section className="rounded-[30px] border border-[#223044] bg-[linear-gradient(180deg,rgba(9,13,22,0.94),rgba(10,14,21,0.78))] p-7 shadow-[0_30px_80px_rgba(0,0,0,0.38)]">
            <div className="border-b border-[#1d2838] pb-5">
              <p className="text-[11px] uppercase tracking-[0.35em] text-[#a98d54]">First Threshold</p>
              <h2 className="mt-2 font-serif text-3xl tracking-[0.08em] text-[#ecd8a0]">Begin New Campaign</h2>
              <p className="mt-3 text-sm leading-6 text-[#94a0b1]">Name the campaign, choose who enters, and set the tone of the opening chapter.</p>
            </div>

            <div className="mt-6 space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <Field
                  label="Campaign Name"
                  placeholder="Ashes at Henesys Gate"
                  value={form.name}
                  onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                />
                <Field
                  label="Player Name"
                  placeholder="Ken"
                  value={form.playerName}
                  onChange={(event) => setForm((prev) => ({ ...prev, playerName: event.target.value }))}
                />
              </div>

              <Field label="Class" isSelect>
                <select
                  value={form.className}
                  onChange={(event) => setForm((prev) => ({ ...prev, className: event.target.value }))}
                  className="w-full rounded-[16px] border border-[#2a3648] bg-[#101722] px-4 py-3 text-sm text-[#f3ede1] shadow-[inset_0_1px_0_rgba(255,255,255,0.02)] outline-none focus:border-[#705a2e]"
                >
                  <option value="">Select class...</option>
                  {(classesQuery.data ?? []).map((classOption) => (
                    <option key={classOption.id} value={classOption.name}>
                      {classOption.name}
                    </option>
                  ))}
                </select>
              </Field>

              <div className="rounded-[22px] border border-[#29364a] bg-[linear-gradient(180deg,rgba(16,21,32,0.95),rgba(11,16,25,0.9))] p-4">
                <p className="text-[10px] uppercase tracking-[0.28em] text-[#8e7750]">Current Tone</p>
                <p className="mt-2 text-xl font-semibold text-[#f5efe2]">Severe, literary, slow-burning</p>
                <p className="mt-2 text-sm leading-6 text-[#98a2b0]">Written like an old road, a cold chapel, and a promise that costs something to keep.</p>
              </div>

              <div className="rounded-[22px] border border-[#29364a] bg-[linear-gradient(180deg,rgba(16,21,32,0.95),rgba(11,16,25,0.9))] p-4">
                <div className="flex items-start gap-4">
                  <div
                    className="group relative shrink-0 cursor-pointer"
                    style={{ width: 80, height: 80 }}
                    onClick={() => portraitInputRef.current?.click()}
                  >
                    {portraitPreview ? (
                      <img src={portraitPreview} alt="portrait" className="h-full w-full rounded-full border border-[#5e4d2a] object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center rounded-full border border-[#5e4d2a] bg-[#121a27]">
                        <span className="text-2xl text-[#5e4d2a]">+</span>
                      </div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition group-hover:opacity-100">
                      <span className="text-xs text-white">Change</span>
                    </div>
                  </div>
                  <input ref={portraitInputRef} type="file" accept="image/*" className="hidden" onChange={handlePortraitSelect} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] uppercase tracking-[0.28em] text-[#8e7750]">Opening Action</p>
                    <p className="mt-2 text-sm italic leading-7 text-[#c7beaf]">
                      The first scene will begin at the edge of a known road, with enough light left to regret turning back.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-[22px] border border-[#29364a] bg-[linear-gradient(180deg,rgba(16,21,32,0.95),rgba(11,16,25,0.9))] p-4">
                <button type="button" onClick={() => setDetailsOpen(!detailsOpen)} className="flex w-full items-center justify-between">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.28em] text-[#8e7750]">Character Details</p>
                    <p className="mt-1 text-sm text-[#95a0af]">Personality, description, scenario, and backstory.</p>
                  </div>
                  <span className="text-2xl text-[#bea26f]">{detailsOpen ? "-" : "+"}</span>
                </button>
                {detailsOpen ? (
                  <div className="mt-4 space-y-3">
                    <textarea
                      value={form.personality}
                      onChange={(event) => setForm((prev) => ({ ...prev, personality: event.target.value }))}
                      rows={3}
                      placeholder="Personality"
                      className="w-full rounded-[16px] border border-[#2a3648] bg-[#101722] px-4 py-3 text-sm text-[#f3ede1] placeholder:text-[#5f6b7d] outline-none focus:border-[#705a2e]"
                    />
                    <textarea
                      value={form.description}
                      onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
                      rows={3}
                      placeholder="Description"
                      className="w-full rounded-[16px] border border-[#2a3648] bg-[#101722] px-4 py-3 text-sm text-[#f3ede1] placeholder:text-[#5f6b7d] outline-none focus:border-[#705a2e]"
                    />
                    <textarea
                      value={form.scenario}
                      onChange={(event) => setForm((prev) => ({ ...prev, scenario: event.target.value }))}
                      rows={3}
                      placeholder="Scenario"
                      className="w-full rounded-[16px] border border-[#2a3648] bg-[#101722] px-4 py-3 text-sm text-[#f3ede1] placeholder:text-[#5f6b7d] outline-none focus:border-[#705a2e]"
                    />
                    <textarea
                      value={form.backstory}
                      onChange={(event) => setForm((prev) => ({ ...prev, backstory: event.target.value }))}
                      rows={3}
                      placeholder="Backstory"
                      className="w-full rounded-[16px] border border-[#2a3648] bg-[#101722] px-4 py-3 text-sm text-[#f3ede1] placeholder:text-[#5f6b7d] outline-none focus:border-[#705a2e]"
                    />
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                onClick={handleCreate}
                disabled={!form.name.trim() || !form.playerName.trim() || !form.className || createMutation.isPending}
                className="w-full rounded-[18px] border border-[#836c3c] bg-[linear-gradient(180deg,#77613a,#574523)] px-5 py-4 text-sm font-semibold tracking-[0.04em] text-[#f8eed8] shadow-[0_12px_26px_rgba(0,0,0,0.32)] transition hover:brightness-110 disabled:opacity-50"
              >
                {createMutation.isPending ? "Beginning..." : "Begin Campaign"}
              </button>
            </div>
          </section>
        </div>
      </div>

      {deletingCampaign ? (
        <div className="pointer-events-auto fixed inset-x-0 bottom-0 z-50 flex justify-center p-8">
          <div className="w-full max-w-[1220px] rounded-[28px] border border-[#5d2430]/50 bg-[linear-gradient(180deg,rgba(11,15,24,0.97),rgba(8,11,18,0.98))] px-7 py-6 shadow-[0_35px_100px_rgba(0,0,0,0.55)] backdrop-blur-md">
            <div className="flex items-center justify-between gap-8">
              <div>
                <p className="text-[11px] uppercase tracking-[0.35em] text-[#c6998e]">Final Erasure</p>
                <h3 className="mt-2 font-serif text-3xl tracking-[0.05em] text-[#f2ece3]">Delete Campaign?</h3>
                <p className="mt-3 max-w-[760px] text-sm leading-7 text-[#c6bdaf]">
                  This will permanently erase <span className="font-semibold text-[#f6efe4]">"{deletingCampaign.name}"</span> and all attached save data. This action cannot be undone.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDeletingCampaign(null)}
                  className="rounded-full border border-[#334154] bg-[#141c29] px-5 py-2.5 text-sm text-[#d6dbe3] hover:brightness-110"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(deletingCampaign.id)}
                  className="rounded-full border border-[#803847] bg-[linear-gradient(180deg,#702432,#561a23)] px-5 py-2.5 text-sm font-semibold text-[#ffe4e6] shadow-[0_8px_18px_rgba(0,0,0,0.3)] hover:brightness-110"
                >
                  Delete Forever
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

