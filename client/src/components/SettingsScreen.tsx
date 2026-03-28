import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createApiProvider,
  createPromptPreset,
  deleteApiProvider,
  deletePromptPreset,
  getApiProviders,
  getPromptPresets,
  getProviderModels,
  getRuntimeSettings,
  importStPromptPreset,
  patchRuntimeSettings,
  setDefaultPromptPreset,
  updateApiProvider,
  updatePromptPreset,
  type ApiProviderRecord,
  type PromptPresetRecord
} from "./api";

type ProviderFormState = {
  name: string;
  baseUrl: string;
  providerType: "nanogpt" | "openai" | "openrouter" | "custom";
  apiKeyEnvVar: string;
  modelsEndpoint: string;
};

type ProviderMutationPayload = {
  name: string;
  baseUrl: string;
  providerType: "nanogpt" | "openai" | "openrouter" | "custom";
  apiKeyEnvVar: string;
  modelsEndpoint?: string;
};

type PromptPresetFormState = {
  name: string;
  systemPrompt: string;
  instructionFormat: string;
};

const emptyProviderForm: ProviderFormState = {
  name: "",
  baseUrl: "",
  providerType: "custom",
  apiKeyEnvVar: "",
  modelsEndpoint: ""
};

const emptyPromptPresetForm: PromptPresetFormState = {
  name: "",
  systemPrompt: "",
  instructionFormat: ""
};

function defaultModelsEndpoint(providerType: ProviderFormState["providerType"]) {
  if (providerType === "nanogpt") return "/api/v1/models";
  if (providerType === "openrouter") return "/api/v1/models";
  return "/v1/models";
}

type SettingsScreenProps = {
  embedded?: boolean;
  initialTab?: "api-config" | "prompts";
};

export function SettingsScreen(props: SettingsScreenProps = {}) {
  const { embedded = false, initialTab = "api-config" } = props;
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"api-config" | "prompts">(initialTab);
  const [newProvider, setNewProvider] = useState<ProviderFormState>(emptyProviderForm);
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [editingProvider, setEditingProvider] = useState<ProviderFormState>(emptyProviderForm);
  const [settingsDraft, setSettingsDraft] = useState({
    narrator_provider_id: null as string | null,
    narrator_model: "",
    extractor_provider_id: null as string | null,
    extractor_model: ""
  });
  const [newPreset, setNewPreset] = useState<PromptPresetFormState>(emptyPromptPresetForm);
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [editingPreset, setEditingPreset] = useState<PromptPresetFormState>(emptyPromptPresetForm);
  const [stImportName, setStImportName] = useState("");
  const [stImportPayload, setStImportPayload] = useState("");
  const [stImportError, setStImportError] = useState<string | null>(null);

  const providersQuery = useQuery({
    queryKey: ["settings", "providers"],
    queryFn: getApiProviders
  });
  const settingsQuery = useQuery({
    queryKey: ["settings", "runtime"],
    queryFn: getRuntimeSettings
  });
  const promptPresetsQuery = useQuery({
    queryKey: ["settings", "prompt-presets"],
    queryFn: getPromptPresets
  });

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!settingsQuery.data) return;
    setSettingsDraft({
      narrator_provider_id: settingsQuery.data.narrator_provider_id,
      narrator_model: settingsQuery.data.narrator_model ?? "",
      extractor_provider_id: settingsQuery.data.extractor_provider_id,
      extractor_model: settingsQuery.data.extractor_model ?? ""
    });
  }, [settingsQuery.data]);

  const narratorModelsQuery = useQuery({
    queryKey: ["settings", "provider-models", settingsDraft.narrator_provider_id],
    queryFn: () => getProviderModels(settingsDraft.narrator_provider_id!),
    enabled: Boolean(settingsDraft.narrator_provider_id),
    retry: false
  });
  const extractorModelsQuery = useQuery({
    queryKey: ["settings", "provider-models", settingsDraft.extractor_provider_id],
    queryFn: () => getProviderModels(settingsDraft.extractor_provider_id!),
    enabled: Boolean(settingsDraft.extractor_provider_id),
    retry: false
  });

  const createProviderMutation = useMutation({
    mutationFn: createApiProvider,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "providers"] });
      setNewProvider(emptyProviderForm);
    }
  });
  const updateProviderMutation = useMutation({
    mutationFn: (args: { providerId: string; payload: ProviderMutationPayload }) =>
      updateApiProvider(args.providerId, args.payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "providers"] });
      setEditingProviderId(null);
      setEditingProvider(emptyProviderForm);
    }
  });
  const deleteProviderMutation = useMutation({
    mutationFn: deleteApiProvider,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "providers"] });
      await queryClient.invalidateQueries({ queryKey: ["settings", "runtime"] });
    }
  });
  const saveSettingsMutation = useMutation({
    mutationFn: patchRuntimeSettings,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "runtime"] });
    }
  });

  const createPresetMutation = useMutation({
    mutationFn: createPromptPreset,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "prompt-presets"] });
      setNewPreset(emptyPromptPresetForm);
    }
  });
  const updatePresetMutation = useMutation({
    mutationFn: (args: { presetId: string; payload: Partial<PromptPresetFormState> }) =>
      updatePromptPreset(args.presetId, args.payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "prompt-presets"] });
      setEditingPresetId(null);
      setEditingPreset(emptyPromptPresetForm);
    }
  });
  const setDefaultPresetMutation = useMutation({
    mutationFn: setDefaultPromptPreset,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "prompt-presets"] });
    }
  });
  const deletePresetMutation = useMutation({
    mutationFn: deletePromptPreset,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "prompt-presets"] });
    }
  });
  const importPresetMutation = useMutation({
    mutationFn: importStPromptPreset,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "prompt-presets"] });
      setStImportName("");
      setStImportPayload("");
      setStImportError(null);
    }
  });

  const providersById = useMemo(
    () => new Map((providersQuery.data ?? []).map((provider) => [provider.id, provider])),
    [providersQuery.data]
  );
  const narratorModels = narratorModelsQuery.data?.models ?? [];
  const extractorModels = extractorModelsQuery.data?.models ?? [];
  const narratorModelFetchFailed = Boolean(settingsDraft.narrator_provider_id) && narratorModelsQuery.isError;
  const extractorModelFetchFailed = Boolean(settingsDraft.extractor_provider_id) && extractorModelsQuery.isError;

  const canCreateProvider =
    newProvider.name.trim().length > 0 &&
    newProvider.baseUrl.trim().length > 0 &&
    newProvider.apiKeyEnvVar.trim().length > 0;
  const canCreatePreset =
    newPreset.name.trim().length > 0 && newPreset.systemPrompt.trim().length > 0;

  const beginEditProvider = (provider: ApiProviderRecord) => {
    setEditingProviderId(provider.id);
    setEditingProvider({
      name: provider.name,
      baseUrl: provider.base_url,
      providerType: provider.provider_type,
      apiKeyEnvVar: provider.api_key_env_var,
      modelsEndpoint: provider.models_endpoint
    });
  };

  const beginEditPreset = (preset: PromptPresetRecord) => {
    setEditingPresetId(preset.id);
    setEditingPreset({
      name: preset.name,
      systemPrompt: preset.system_prompt,
      instructionFormat: preset.instruction_format
    });
  };

  const onImportStPreset = () => {
    setStImportError(null);
    if (!stImportPayload.trim()) {
      setStImportError("Import JSON is required.");
      return;
    }
    try {
      const parsed = JSON.parse(stImportPayload) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Preset JSON must be an object.");
      }
      const payload: Record<string, unknown> = parsed as Record<string, unknown>;
      if (stImportName.trim()) payload.name = stImportName.trim();
      importPresetMutation.mutate(payload);
    } catch (error) {
      setStImportError(error instanceof Error ? error.message : "Invalid JSON payload.");
    }
  };

  return (
    <main className={embedded ? "h-full text-[#f4efe5]" : "min-h-screen bg-[#06080d] px-6 py-8 text-[#f4efe5]"}>
      <div className={embedded ? "" : "mx-auto max-w-[1200px]"}>
        {!embedded ? (
          <header className="mb-6 rounded-2xl border border-[#223044] bg-[#0e141f] px-6 py-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.35em] text-[#a98d54]">System Config</p>
                <h1 className="mt-2 font-serif text-3xl tracking-[0.08em] text-[#ecd8a0]">Settings</h1>
              </div>
              <a
                href="/"
                className="rounded-full border border-[#324158] bg-[#101722] px-4 py-2 text-sm text-[#c4cbd7] transition hover:border-[#705a2e] hover:text-[#f0e2bc]"
              >
                Back
              </a>
            </div>
          </header>
        ) : null}

        <div className="mb-4 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("api-config")}
            className={`rounded-full border px-4 py-2 text-sm ${
              activeTab === "api-config"
                ? "border-[#705a2e] bg-[#2a2011] text-[#f0e2bc]"
                : "border-[#324158] bg-[#101722] text-[#c4cbd7]"
            }`}
          >
            API Config
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("prompts")}
            className={`rounded-full border px-4 py-2 text-sm ${
              activeTab === "prompts"
                ? "border-[#705a2e] bg-[#2a2011] text-[#f0e2bc]"
                : "border-[#324158] bg-[#101722] text-[#c4cbd7]"
            }`}
          >
            Prompts
          </button>
        </div>

        {activeTab === "api-config" ? (
          <section className="space-y-6">
            <article className="rounded-2xl border border-[#223044] bg-[#0e141f] p-5">
              <h2 className="mb-3 font-serif text-2xl text-[#ecd8a0]">Provider Profiles</h2>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                <input
                  value={newProvider.name}
                  onChange={(event) => setNewProvider((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder="Name"
                  className="rounded-lg border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm"
                />
                <input
                  value={newProvider.baseUrl}
                  onChange={(event) => setNewProvider((prev) => ({ ...prev, baseUrl: event.target.value }))}
                  placeholder="Base URL"
                  className="rounded-lg border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm"
                />
                <select
                  value={newProvider.providerType}
                  onChange={(event) =>
                    setNewProvider((prev) => {
                      const providerType = event.target.value as ProviderFormState["providerType"];
                      return {
                        ...prev,
                        providerType,
                        modelsEndpoint:
                          prev.modelsEndpoint.trim().length > 0
                            ? prev.modelsEndpoint
                            : defaultModelsEndpoint(providerType)
                      };
                    })
                  }
                  className="rounded-lg border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm"
                >
                  <option value="custom">custom</option>
                  <option value="openai">openai</option>
                  <option value="openrouter">openrouter</option>
                  <option value="nanogpt">nanogpt</option>
                </select>
                <input
                  value={newProvider.apiKeyEnvVar}
                  onChange={(event) =>
                    setNewProvider((prev) => ({ ...prev, apiKeyEnvVar: event.target.value }))
                  }
                  placeholder="API key env var"
                  className="rounded-lg border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm"
                />
                <input
                  value={newProvider.modelsEndpoint}
                  onChange={(event) =>
                    setNewProvider((prev) => ({ ...prev, modelsEndpoint: event.target.value }))
                  }
                  placeholder="Models endpoint (optional)"
                  className="rounded-lg border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={!canCreateProvider || createProviderMutation.isPending}
                onClick={() =>
                  createProviderMutation.mutate({
                    name: newProvider.name.trim(),
                    baseUrl: newProvider.baseUrl.trim(),
                    providerType: newProvider.providerType,
                    apiKeyEnvVar: newProvider.apiKeyEnvVar.trim(),
                    modelsEndpoint: newProvider.modelsEndpoint.trim() || undefined
                  })
                }
                className="mt-3 rounded-lg border border-[#836c3c] bg-[#574523] px-4 py-2 text-sm font-semibold text-[#f8eed8] disabled:opacity-60"
              >
                Add Provider
              </button>

              <div className="mt-4 space-y-3">
                {(providersQuery.data ?? []).map((provider) => {
                  const isEditing = editingProviderId === provider.id;
                  return (
                    <div key={provider.id} className="rounded-xl border border-[#2a3648] bg-[#101722] p-3">
                      {isEditing ? (
                        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
                          <input
                            value={editingProvider.name}
                            onChange={(event) => setEditingProvider((prev) => ({ ...prev, name: event.target.value }))}
                            className="rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                          />
                          <input
                            value={editingProvider.baseUrl}
                            onChange={(event) => setEditingProvider((prev) => ({ ...prev, baseUrl: event.target.value }))}
                            className="rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                          />
                          <select
                            value={editingProvider.providerType}
                            onChange={(event) =>
                              setEditingProvider((prev) => ({
                                ...prev,
                                providerType: event.target.value as ProviderFormState["providerType"]
                              }))
                            }
                            className="rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                          >
                            <option value="custom">custom</option>
                            <option value="openai">openai</option>
                            <option value="openrouter">openrouter</option>
                            <option value="nanogpt">nanogpt</option>
                          </select>
                          <input
                            value={editingProvider.apiKeyEnvVar}
                            onChange={(event) =>
                              setEditingProvider((prev) => ({ ...prev, apiKeyEnvVar: event.target.value }))
                            }
                            className="rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                          />
                          <input
                            value={editingProvider.modelsEndpoint}
                            onChange={(event) =>
                              setEditingProvider((prev) => ({ ...prev, modelsEndpoint: event.target.value }))
                            }
                            className="rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                          />
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <p className="text-base font-semibold text-[#f3ede1]">{provider.name}</p>
                          <p className="text-xs text-[#a6b0bf]">
                            {provider.provider_type} | {provider.base_url}
                          </p>
                          <p className="text-xs text-[#a6b0bf]">
                            env: {provider.api_key_env_var} | models: {provider.models_endpoint}
                          </p>
                        </div>
                      )}
                      <div className="mt-2 flex gap-2">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                updateProviderMutation.mutate({
                                  providerId: provider.id,
                                  payload: {
                                    name: editingProvider.name.trim(),
                                    baseUrl: editingProvider.baseUrl.trim(),
                                    providerType: editingProvider.providerType,
                                    apiKeyEnvVar: editingProvider.apiKeyEnvVar.trim(),
                                    modelsEndpoint: editingProvider.modelsEndpoint.trim() || undefined
                                  }
                                })
                              }
                              className="rounded-lg border border-[#836c3c] bg-[#574523] px-3 py-1.5 text-sm text-[#f8eed8]"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingProviderId(null)}
                              className="rounded-lg border border-[#2a3648] bg-[#141f2d] px-3 py-1.5 text-sm text-[#c4cbd7]"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => beginEditProvider(provider)}
                              className="rounded-lg border border-[#2a3648] bg-[#141f2d] px-3 py-1.5 text-sm text-[#c4cbd7]"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteProviderMutation.mutate(provider.id)}
                              className="rounded-lg border border-[#7a2f3b] bg-[#34151c] px-3 py-1.5 text-sm text-[#f2b5c0]"
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>

            <article className="rounded-2xl border border-[#223044] bg-[#0e141f] p-5">
              <h2 className="mb-3 font-serif text-2xl text-[#ecd8a0]">Model Role Assignment</h2>
              <div className="grid gap-5 md:grid-cols-2">
                <div className="rounded-xl border border-[#2a3648] bg-[#101722] p-4">
                  <p className="mb-2 text-sm font-semibold text-[#f3ede1]">Narrator</p>
                  <select
                    value={settingsDraft.narrator_provider_id ?? ""}
                    onChange={(event) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        narrator_provider_id: event.target.value || null,
                        narrator_model: ""
                      }))
                    }
                    className="mb-2 w-full rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                  >
                    <option value="">Select provider</option>
                    {(providersQuery.data ?? []).map((provider) => (
                      <option key={provider.id} value={provider.id}>
                        {provider.name}
                      </option>
                    ))}
                  </select>
                  {settingsDraft.narrator_provider_id &&
                  !narratorModelFetchFailed &&
                  narratorModels.length > 0 ? (
                    <select
                      value={settingsDraft.narrator_model}
                      onChange={(event) =>
                        setSettingsDraft((prev) => ({ ...prev, narrator_model: event.target.value }))
                      }
                      className="w-full rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                    >
                      <option value="">Select model</option>
                      {narratorModels.map((model) => (
                        <option key={model} value={model}>
                          {model}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={settingsDraft.narrator_model}
                      onChange={(event) =>
                        setSettingsDraft((prev) => ({ ...prev, narrator_model: event.target.value }))
                      }
                      placeholder={
                        narratorModelFetchFailed ? "Model fetch failed. Enter model manually." : "Model id"
                      }
                      className="w-full rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                    />
                  )}
                </div>
                <div className="rounded-xl border border-[#2a3648] bg-[#101722] p-4">
                  <p className="mb-2 text-sm font-semibold text-[#f3ede1]">Extractor</p>
                  <select
                    value={settingsDraft.extractor_provider_id ?? ""}
                    onChange={(event) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        extractor_provider_id: event.target.value || null,
                        extractor_model: ""
                      }))
                    }
                    className="mb-2 w-full rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                  >
                    <option value="">Select provider</option>
                    {(providersQuery.data ?? []).map((provider) => (
                      <option key={provider.id} value={provider.id}>
                        {provider.name}
                      </option>
                    ))}
                  </select>
                  {settingsDraft.extractor_provider_id &&
                  !extractorModelFetchFailed &&
                  extractorModels.length > 0 ? (
                    <select
                      value={settingsDraft.extractor_model}
                      onChange={(event) =>
                        setSettingsDraft((prev) => ({ ...prev, extractor_model: event.target.value }))
                      }
                      className="w-full rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                    >
                      <option value="">Select model</option>
                      {extractorModels.map((model) => (
                        <option key={model} value={model}>
                          {model}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={settingsDraft.extractor_model}
                      onChange={(event) =>
                        setSettingsDraft((prev) => ({ ...prev, extractor_model: event.target.value }))
                      }
                      placeholder={
                        extractorModelFetchFailed ? "Model fetch failed. Enter model manually." : "Model id"
                      }
                      className="w-full rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                    />
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  saveSettingsMutation.mutate({
                    narrator_provider_id: settingsDraft.narrator_provider_id,
                    narrator_model: settingsDraft.narrator_model.trim() || null,
                    extractor_provider_id: settingsDraft.extractor_provider_id,
                    extractor_model: settingsDraft.extractor_model.trim() || null
                  })
                }
                className="mt-4 rounded-lg border border-[#836c3c] bg-[#574523] px-4 py-2 text-sm font-semibold text-[#f8eed8]"
              >
                Save Assignments
              </button>
            </article>
          </section>
        ) : null}

        {activeTab === "prompts" ? (
          <section className="space-y-6">
            <article className="rounded-2xl border border-[#223044] bg-[#0e141f] p-5">
              <h2 className="mb-3 font-serif text-2xl text-[#ecd8a0]">Prompt Presets</h2>
              <div className="grid gap-3 md:grid-cols-2">
                <input
                  value={newPreset.name}
                  onChange={(event) => setNewPreset((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder="Preset name"
                  className="rounded-lg border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm"
                />
                <input
                  value={newPreset.instructionFormat}
                  onChange={(event) =>
                    setNewPreset((prev) => ({ ...prev, instructionFormat: event.target.value }))
                  }
                  placeholder="Instruction format (optional)"
                  className="rounded-lg border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm"
                />
                <textarea
                  value={newPreset.systemPrompt}
                  onChange={(event) =>
                    setNewPreset((prev) => ({ ...prev, systemPrompt: event.target.value }))
                  }
                  rows={8}
                  placeholder="System prompt"
                  className="md:col-span-2 rounded-lg border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={!canCreatePreset || createPresetMutation.isPending}
                onClick={() =>
                  createPresetMutation.mutate({
                    name: newPreset.name.trim(),
                    systemPrompt: newPreset.systemPrompt.trim(),
                    instructionFormat: newPreset.instructionFormat.trim() || undefined
                  })
                }
                className="mt-3 rounded-lg border border-[#836c3c] bg-[#574523] px-4 py-2 text-sm font-semibold text-[#f8eed8] disabled:opacity-60"
              >
                Add Preset
              </button>

              <div className="mt-4 space-y-3">
                {(promptPresetsQuery.data ?? []).map((preset) => {
                  const isEditing = editingPresetId === preset.id;
                  return (
                    <div key={preset.id} className="rounded-xl border border-[#2a3648] bg-[#101722] p-3">
                      {isEditing ? (
                        <div className="grid gap-2">
                          <input
                            value={editingPreset.name}
                            onChange={(event) => setEditingPreset((prev) => ({ ...prev, name: event.target.value }))}
                            className="rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                          />
                          <input
                            value={editingPreset.instructionFormat}
                            onChange={(event) =>
                              setEditingPreset((prev) => ({ ...prev, instructionFormat: event.target.value }))
                            }
                            className="rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                          />
                          <textarea
                            value={editingPreset.systemPrompt}
                            onChange={(event) =>
                              setEditingPreset((prev) => ({ ...prev, systemPrompt: event.target.value }))
                            }
                            rows={8}
                            className="rounded-lg border border-[#2a3648] bg-[#0d131d] px-3 py-2 text-sm"
                          />
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-base font-semibold text-[#f3ede1]">{preset.name}</p>
                            {preset.is_default ? (
                              <span className="rounded border border-[#7b6635] bg-[#2b2112] px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-[#e7cc92]">
                                Default
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-[#8ea0b8]">format: {preset.instruction_format || "none"}</p>
                          <pre className="max-h-[240px] overflow-y-auto whitespace-pre-wrap rounded border border-[#2a3648] bg-[#0d131d] p-3 text-xs text-[#c8d4e6]">
                            {preset.system_prompt}
                          </pre>
                        </div>
                      )}
                      <div className="mt-2 flex gap-2">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                updatePresetMutation.mutate({
                                  presetId: preset.id,
                                  payload: {
                                    name: editingPreset.name.trim(),
                                    instructionFormat: editingPreset.instructionFormat.trim(),
                                    systemPrompt: editingPreset.systemPrompt.trim()
                                  }
                                })
                              }
                              className="rounded-lg border border-[#836c3c] bg-[#574523] px-3 py-1.5 text-sm text-[#f8eed8]"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPresetId(null)}
                              className="rounded-lg border border-[#2a3648] bg-[#141f2d] px-3 py-1.5 text-sm text-[#c4cbd7]"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => beginEditPreset(preset)}
                              className="rounded-lg border border-[#2a3648] bg-[#141f2d] px-3 py-1.5 text-sm text-[#c4cbd7]"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={preset.is_default}
                              onClick={() => setDefaultPresetMutation.mutate(preset.id)}
                              className="rounded-lg border border-[#6e5728] bg-[#2c220f] px-3 py-1.5 text-sm text-[#e7cc92] disabled:opacity-60"
                            >
                              Set Default
                            </button>
                            <button
                              type="button"
                              onClick={() => deletePresetMutation.mutate(preset.id)}
                              className="rounded-lg border border-[#7a2f3b] bg-[#34151c] px-3 py-1.5 text-sm text-[#f2b5c0]"
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
            <article className="rounded-2xl border border-[#223044] bg-[#0e141f] p-5">
              <h2 className="mb-3 font-serif text-2xl text-[#ecd8a0]">Import SillyTavern Preset</h2>
              <input
                value={stImportName}
                onChange={(event) => setStImportName(event.target.value)}
                placeholder="Preset name override (optional)"
                className="mb-3 w-full rounded-lg border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm"
              />
              <textarea
                rows={10}
                value={stImportPayload}
                onChange={(event) => setStImportPayload(event.target.value)}
                placeholder='Paste exported ST preset JSON (must include "prompts")'
                className="w-full rounded-lg border border-[#2a3648] bg-[#101722] px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={importPresetMutation.isPending}
                onClick={onImportStPreset}
                className="mt-3 rounded-lg border border-[#836c3c] bg-[#574523] px-4 py-2 text-sm font-semibold text-[#f8eed8] disabled:opacity-60"
              >
                Import Preset
              </button>
              {stImportError ? <p className="mt-2 text-sm text-[#e2a8ad]">{stImportError}</p> : null}
            </article>
          </section>
        ) : null}

        {(narratorModelsQuery.error || extractorModelsQuery.error) &&
        (settingsDraft.narrator_provider_id || settingsDraft.extractor_provider_id) ? (
          <p className="mt-3 text-sm text-[#c9b27a]">Model fetch failed; manual model entry is enabled.</p>
        ) : null}
        {settingsDraft.narrator_provider_id && !providersById.has(settingsDraft.narrator_provider_id) ? (
          <p className="mt-2 text-sm text-[#c9b27a]">Narrator provider no longer exists.</p>
        ) : null}
        {settingsDraft.extractor_provider_id && !providersById.has(settingsDraft.extractor_provider_id) ? (
          <p className="mt-2 text-sm text-[#c9b27a]">Extractor provider no longer exists.</p>
        ) : null}
        {promptPresetsQuery.error ? (
          <p className="mt-2 text-sm text-[#e2a8ad]">Failed to load prompt presets.</p>
        ) : null}
      </div>
    </main>
  );
}
