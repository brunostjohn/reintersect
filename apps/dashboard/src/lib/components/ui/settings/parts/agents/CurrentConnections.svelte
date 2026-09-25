<script lang="ts">
  import type { ConnectedProviderRecord } from "./providerRow";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import AddConnections from "$lib/components/ui/settings/parts/agents/AddConnections.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";
  import ProviderOption from "./ProviderOption.svelte";
  import ProvidersError from "./ProvidersError.svelte";
  import ProvidersSkeleton from "./ProvidersSkeleton.svelte";
  import { toProviderRow } from "./providerRow";
  import { RefreshingIndicator } from "./refreshingIndicator.svelte";

  const providersQuery = useZeroQuery(() => queries.ai.modelProviders({}));
  const agentNoun = useAgentNoun();

  const rows = $derived(
    ((providersQuery.current ?? []) as ConnectedProviderRecord[]).map(toProviderRow),
  );

  const refreshing = new RefreshingIndicator();

  $effect(() => refreshing.track(providersQuery.incompleteWithData));
</script>

<div class="space-y-2 mb-8">
  <span class="block text-sm font-medium text-muted-foreground"
    >{m.settings_agents_providers_heading()}</span
  >
  <nav
    aria-label={m.common_labels_noun_settings({ nounTitlePlural: agentNoun.titlePlural })}
    class="overflow-hidden rounded-xl border border-muted-foreground/20"
  >
    {#if providersQuery.error}
      <ProvidersError onRetry={() => providersQuery.refetch()} />
    {:else if providersQuery.loading}
      <ProvidersSkeleton />
    {:else}
      {#if refreshing.visible}
        <div
          class="flex items-center gap-1.5 border-b border-border/70 bg-muted/20 px-4 py-1.5 text-xs text-muted-foreground sm:px-5"
          aria-live="polite"
          data-testid="providers-refreshing"
        >
          <LoaderCircle class="size-3.5 animate-spin" />
          {m.common_status_refreshing()}
        </div>
      {/if}

      {#each rows as row, index (row.provider)}
        <ProviderOption {row} />
        {#if index < rows.length - 1}
          <div class="border-t border-border/70"></div>
        {/if}
      {/each}
      <AddConnections hasAnyProvidersConnected={rows.length > 0} />
    {/if}
  </nav>
</div>
