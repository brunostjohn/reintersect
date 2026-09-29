<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import { m } from "@reintersect/copy/messages";
  import { mutators, queries } from "@reintersect/zero";
  import { createQuery } from "@tanstack/svelte-query";
  import { Array, Option } from "effect";
  import { availableModelsQueryOptions } from "$lib/components/agents/composer/modelQueries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import PreferenceRow from "$lib/components/ui/settings/parts/user/PreferenceRow.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import CircleAgentModelError from "./CircleAgentModelError.svelte";
  import CircleAgentModelSection from "./CircleAgentModelSection.svelte";
  import { CIRCLE_AGENT_PROVIDERS, providerModels } from "./circleAgentModels";
  import ProvidersSkeleton from "./ProvidersSkeleton.svelte";
  import { providerDisplayName } from "./providerRow";
  import WorkspaceCircleAgentProviderRow from "./WorkspaceCircleAgentProviderRow.svelte";

  const NO_PREFERENCE = "none" as const;
  const PREFERENCE_OPTIONS = [
    ...Array.map(CIRCLE_AGENT_PROVIDERS, (provider) => ({
      value: provider,
      label: providerDisplayName(provider),
    })),
    { value: NO_PREFERENCE, label: m.settings_agents_circle_agent_model_workspace_both_none() },
  ];

  const auth = useAuthContext();
  const modelsQuery = createQuery(() => availableModelsQueryOptions(auth.userId));
  const workspaceQuery = useZeroQuery(() => queries.orgs.circleAgentModels());
  const setModel = useZeroMutation(() => ({
    mutator: mutators.org.setCircleAgentModel,
    errorMessage: m.settings_agents_overview_save_setting_failed(),
    settlement: "authoritative",
    key: ({ provider }) => provider,
  }));
  const clearModel = useZeroMutation(() => ({
    mutator: mutators.org.clearCircleAgentModel,
    errorMessage: m.settings_agents_overview_save_setting_failed(),
    settlement: "authoritative",
    key: ({ provider }) => provider,
  }));
  const setProvider = useZeroMutation(() => ({
    mutator: mutators.org.setCircleAgentProvider,
    errorMessage: m.settings_agents_overview_save_setting_failed(),
    settlement: "authoritative",
  }));

  const models = $derived(modelsQuery.data?.models ?? []);
  const rows = $derived(workspaceQuery.current?.circleAgentModels ?? []);
  const preference = $derived(workspaceQuery.current?.circleAgentProvider ?? NO_PREFERENCE);
  const status = $derived.by(() => {
    if (modelsQuery.isError || workspaceQuery.error) return "error";
    if (modelsQuery.isPending || workspaceQuery.loading) return "loading";

    return "ready";
  });

  const storedFor = (provider: ModelProvider) =>
    Option.getOrUndefined(Array.findFirst(rows, (row) => row.provider === provider));

  const choosePreference = (value: ModelProvider | typeof NO_PREFERENCE) => {
    void setProvider.mutate({ provider: value === NO_PREFERENCE ? null : value });
  };

  const retry = () => {
    workspaceQuery.refetch();
    void modelsQuery.refetch();
  };
</script>

<CircleAgentModelSection description={m.settings_agents_circle_agent_model_workspace_description()}>
  {#snippet children(headingId)}
    <fieldset
      aria-labelledby={headingId}
      class="@container min-w-0 overflow-hidden rounded-xl border border-muted-foreground/20"
    >
      {#if status === "error"}
        <CircleAgentModelError onRetry={retry} />
      {:else if status === "loading"}
        <ProvidersSkeleton rows={3} />
      {:else}
        {#each CIRCLE_AGENT_PROVIDERS as provider (provider)}
          <WorkspaceCircleAgentProviderRow
            {provider}
            models={providerModels(models, provider)}
            stored={storedFor(provider)}
            pending={setModel.isPendingFor(provider) || clearModel.isPendingFor(provider)}
            onChange={(choice) => void setModel.mutate(choice)}
            onClear={() => void clearModel.mutate({ provider })}
          />
          <div class="border-t border-border/70"></div>
        {/each}
        <PreferenceRow
          label={m.settings_agents_circle_agent_model_workspace_both_title()}
          description={m.settings_agents_circle_agent_model_workspace_both_description()}
          value={preference}
          options={PREFERENCE_OPTIONS}
          onChange={choosePreference}
        />
      {/if}
    </fieldset>
  {/snippet}
</CircleAgentModelSection>
