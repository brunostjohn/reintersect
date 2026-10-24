<script lang="ts">
  import PlugZap from "@lucide/svelte/icons/plug-zap";
  import { m } from "@reintersect/copy/messages";
  import { Button, RadioGroup, Skeleton } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { createQuery } from "@tanstack/svelte-query";
  import { availableModelsQueryOptions } from "$lib/components/agents/composer/modelQueries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import CircleAgentModelError from "./CircleAgentModelError.svelte";
  import CircleAgentModelPicker from "./CircleAgentModelPicker.svelte";
  import CircleAgentModelSection from "./CircleAgentModelSection.svelte";
  import { choiceModel, resolveWorkspaceDefault, selectableModels } from "./circleAgentModels";

  const OPTION_CLASS =
    "flex cursor-pointer items-center gap-4 px-4 py-4 transition-colors active:bg-muted [@media(hover:hover)]:hover:bg-accent/40 sm:px-5";

  const auth = useAuthContext();
  const modelsQuery = createQuery(() => availableModelsQueryOptions(auth.userId));
  const overrideQuery = useZeroQuery(() => queries.people.myCircleAgentModel());
  const workspaceQuery = useZeroQuery(() => queries.orgs.circleAgentModels());
  const poolQuery = useZeroQuery(() => queries.modelPool.status());
  const setModel = useZeroMutation(() => ({
    mutator: mutators.member.setCircleAgentModel,
    errorMessage: m.settings_agents_overview_save_setting_failed(),
    settlement: "authoritative",
  }));
  const clearModel = useZeroMutation(() => ({
    mutator: mutators.member.clearCircleAgentModel,
    errorMessage: m.settings_agents_overview_save_setting_failed(),
    settlement: "authoritative",
  }));
  const id = $props.id();

  let pickingModel = $state(false);

  const models = $derived(selectableModels(modelsQuery.data?.models ?? []));
  const override = $derived(overrideQuery.current);
  const mode = $derived(override !== undefined || pickingModel ? "specific" : "default");
  const saving = $derived(setModel.isPending || clearModel.isPending);
  const status = $derived.by(() => {
    if (modelsQuery.isError || overrideQuery.error || workspaceQuery.error) return "error";
    if (
      modelsQuery.isPending ||
      overrideQuery.loading ||
      workspaceQuery.loading ||
      poolQuery.loading
    ) {
      return "loading";
    }
    if (models.length === 0) return "noProvider";

    return "ready";
  });

  const workspaceDefault = $derived(
    resolveWorkspaceDefault({
      models,
      workspaceModels: workspaceQuery.current?.circleAgentModels ?? [],
      preferredProvider: workspaceQuery.current?.circleAgentProvider ?? null,
    }),
  );
  const defaultDescription = $derived(
    workspaceDefault === undefined
      ? m.settings_agents_circle_agent_model_default_automatic()
      : m.settings_agents_circle_agent_model_default_current({
          model: workspaceDefault.model.displayName,
        }),
  );
  const poolNote = $derived(
    poolQuery.current?.claudeUsable || poolQuery.current?.codexUsable
      ? m.settings_agents_circle_agent_model_pool_note()
      : undefined,
  );
  const specificDescription = $derived(
    override !== undefined && choiceModel(models, override) === undefined
      ? m.settings_agents_circle_agent_model_specific_unavailable()
      : m.settings_agents_circle_agent_model_specific_description(),
  );

  const selectMode = (value: string) => {
    pickingModel = value === "specific";

    if (value === "default" && override !== undefined) void clearModel.mutate({});
  };

  const retry = () => {
    overrideQuery.refetch();
    workspaceQuery.refetch();
    void modelsQuery.refetch();
  };
</script>

<CircleAgentModelSection
  description={m.settings_agents_circle_agent_model_description()}
  note={poolNote}
>
  {#snippet children(headingId)}
    {#if status === "ready"}
      <RadioGroup.Root
        value={mode}
        onValueChange={selectMode}
        disabled={saving}
        aria-labelledby={headingId}
        class="gap-0 overflow-hidden rounded-xl border border-muted-foreground/20"
      >
        <label for={`${id}-default`} class={OPTION_CLASS}>
          <span class="min-w-0 flex-1 select-none">
            <span class="block text-sm font-medium">
              {m.settings_agents_circle_agent_model_default_title()}
            </span>
            <span class="mt-px block text-[13px] text-muted-foreground">{defaultDescription}</span>
          </span>
          <RadioGroup.Item id={`${id}-default`} value="default" class="shrink-0" />
        </label>
        <div class="border-t border-border/70"></div>
        <label for={`${id}-specific`} class={OPTION_CLASS}>
          <span class="min-w-0 flex-1 select-none">
            <span class="block text-sm font-medium">
              {m.settings_agents_circle_agent_model_specific_title()}
            </span>
            <span class="mt-px block text-[13px] text-muted-foreground">{specificDescription}</span>
          </span>
          <RadioGroup.Item id={`${id}-specific`} value="specific" class="shrink-0" />
        </label>
        {#if mode === "specific"}
          <div class="flex px-4 pb-4 sm:px-5">
            <CircleAgentModelPicker
              {models}
              choice={override}
              disabled={saving}
              onChange={(choice) => void setModel.mutate(choice)}
            />
          </div>
        {/if}
      </RadioGroup.Root>
    {:else}
      <div class="@container overflow-hidden rounded-xl border border-muted-foreground/20">
        {#if status === "error"}
          <CircleAgentModelError onRetry={retry} />
        {:else if status === "loading"}
          {#each ["default", "specific"] as row, index (row)}
            <div
              class={["flex items-center gap-4 px-4 py-4 sm:px-5", index > 0 && "border-t border-border/70"]}
              data-testid="circle-agent-model-skeleton-row"
            >
              <div class="min-w-0 flex-1 space-y-1.5">
                <Skeleton class="h-4 w-36" />
                <Skeleton class="h-3 w-52 max-w-full" />
              </div>
              <Skeleton class="size-4 shrink-0 rounded-full" />
            </div>
          {/each}
        {:else}
          <div class="flex flex-col gap-3 px-4 py-4 @md:flex-row @md:items-center sm:px-5">
            <div class="flex min-w-0 flex-1 items-start gap-3.5">
              <PlugZap class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium">{m.agents_no_provider_heading_none()}</span>
                <span class="mt-px block text-[13px] text-muted-foreground">
                  {m.settings_agents_circle_agent_model_no_provider_description()}
                </span>
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              class="ml-7.5 shrink-0 self-start @md:ml-0 @md:self-center"
              onclick={() => (providerConnection.open = true)}
            >
              {m.agents_no_provider_connect_action()}
            </Button>
          </div>
        {/if}
      </div>
    {/if}
  {/snippet}
</CircleAgentModelSection>
