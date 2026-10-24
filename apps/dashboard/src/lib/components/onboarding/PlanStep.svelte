<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { ConnectedProviderRecord } from "$lib/components/ui/settings/parts/agents/providerRow";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import ConnectSteps from "$lib/components/ui/settings/parts/agents/connect/ConnectSteps.svelte";
  import ProviderDisplayName from "$lib/components/ui/settings/parts/agents/ProviderDisplayName.svelte";
  import ProviderIcon from "$lib/components/ui/settings/parts/agents/ProviderIcon.svelte";
  import ProviderOption from "$lib/components/ui/settings/parts/agents/ProviderOption.svelte";
  import { toProviderRow } from "$lib/components/ui/settings/parts/agents/providerRow";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";
  import OnboardingShell from "./OnboardingShell.svelte";
  import StepActions from "./StepActions.svelte";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  const PLAN_PROVIDERS = [
    "AnthropicClaudeCode",
    "OpenAICodex",
  ] as const satisfies readonly ModelProvider[];

  const flow = useOnboardingFlow();
  const agentNoun = useAgentNoun();
  const providersQuery = useZeroQuery(() => queries.ai.modelProviders({}));

  let selected = $state<ModelProvider | undefined>(undefined);

  const rows = $derived(
    ((providersQuery.current ?? []) as ConnectedProviderRecord[]).map(toProviderRow),
  );
  const connected = $derived(rows.some((row) => !row.needsReconnect));
  const connecting = $derived(selected !== undefined);
  const laterHint = $derived(
    m.onboarding_plan_later_hint({ nounTitlePlural: agentNoun.titlePlural }),
  );

  const selectProvider = (provider: ModelProvider) => {
    selected = provider;
    analytics.capture("onboarding_plan_provider_selected", { provider });
  };

  const planConnected = () => {
    if (selected) analytics.capture("onboarding_plan_connected", { provider: selected });

    void flow.continue();
  };
</script>

<OnboardingShell
  title={m.onboarding_plan_title()}
  description={m.onboarding_plan_description({ nounTitlePlural: agentNoun.titlePlural })}
>
  {#if connected && !connecting}
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#each rows as row, index (row.id)}
        {#if index > 0}
          <div class="border-t border-border/70"></div>
        {/if}
        <ProviderOption {row} />
      {/each}
    </div>

    <p class="mt-3 text-sm text-muted-foreground">
      {m.onboarding_plan_connected_prefix()}
      <a href="/settings/agents" class="underline underline-offset-4 hover:text-foreground"
        >{m.common_labels_noun_settings({ nounTitlePlural: agentNoun.titlePlural })}</a
      >.
    </p>
  {:else if selected}
    <div class="mb-5 flex items-center gap-3">
      <div
        class="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40"
        aria-hidden="true"
      >
        <ProviderIcon provider={selected} class="size-4 text-foreground" />
      </div>
      <p class="text-sm font-medium">
        {m.common_actions_connect()} <ProviderDisplayName provider={selected} textOnly />
      </p>
    </div>

    <ConnectSteps provider={selected} owner="personal" onConnected={planConnected} />

    <button
      type="button"
      class="mx-auto mt-5 block rounded-md px-2 py-1 text-[13px] text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
      onclick={() => (selected = undefined)}
    >
      {m.onboarding_plan_choose_different()}
    </button>
  {:else}
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      {#each PLAN_PROVIDERS as provider, index (provider)}
        {#if index > 0}
          <div class="border-t border-border/70"></div>
        {/if}
        <button
          type="button"
          class="group flex w-full items-center gap-3.5 px-4 py-4 text-left transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
          onclick={() => selectProvider(provider)}
        >
          <ProviderIcon {provider} />
          <ProviderDisplayName {provider} class="min-w-0 flex-1 truncate" />
          <ChevronRight
            class="mr-1 size-4 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
          />
        </button>
      {/each}
    </div>
  {/if}

  <StepActions
    showPrimary={!connecting}
    onPrimary={() => flow.continue()}
    skippable
    onSkip={() => flow.skip()}
    hint={connected ? undefined : laterHint}
  />
</OnboardingShell>
