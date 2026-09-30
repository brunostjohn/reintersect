<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { ProviderSummary } from "./providerSummary";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible } from "@reintersect/ui";
  import { Array } from "effect";
  import ProviderAverage from "./ProviderAverage.svelte";
  import ProviderDisplayName from "./ProviderDisplayName.svelte";
  import ProviderIcon from "./ProviderIcon.svelte";

  interface Props {
    provider: ModelProvider;
    summary: ProviderSummary;
    now: Date;
    labelId: string;
  }

  const { provider, summary, now, labelId }: Props = $props();

  const counts = $derived(
    Array.filter(
      [
        {
          key: "ready",
          count: summary.ready,
          text: m.settings_agents_provider_ready_count({ count: summary.ready }),
          tone: "text-foreground",
        },
        {
          key: "limited",
          count: summary.limited,
          text: m.settings_agents_provider_limited_count({ count: summary.limited }),
          tone: "text-red-700 dark:text-red-400",
        },
        {
          key: "reconnect",
          count: summary.needsReconnect,
          text: m.settings_agents_provider_reconnect_count({ count: summary.needsReconnect }),
          tone: "text-amber-700 dark:text-amber-300",
        },
      ],
      (entry) => entry.count > 0,
    ),
  );
</script>

{#snippet identity()}
  <span class="flex h-5 shrink-0 items-center" aria-hidden="true"><ProviderIcon {provider} /></span>
  <span id={labelId} class="min-w-0 flex-1 truncate text-left"
    ><ProviderDisplayName {provider} /></span
  >
{/snippet}

{#if summary.total > 1}
  <Collapsible.Trigger
    class="group/trigger -mx-2 flex min-h-9 w-[calc(100%+1rem)] items-center gap-3.5 rounded-md px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    {@render identity()}
    <span
      class="flex shrink-0 items-center gap-1 text-[13px] tabular-nums text-muted-foreground transition-colors group-hover/trigger:text-foreground group-data-[state=open]/trigger:text-foreground"
    >
      {m.settings_agents_provider_account_count({ count: summary.total })}
      <ChevronDown
        class="size-3.5 shrink-0 transition-transform group-data-[state=open]/trigger:rotate-180 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </span>
  </Collapsible.Trigger>

  <div class="space-y-1.5 pb-4 sm:pl-[1.875rem]">
    <p
      class="flex flex-wrap items-baseline gap-x-1.5 text-[13px] tabular-nums text-muted-foreground"
      data-testid="provider-counts"
    >
      {#each counts as entry, index (entry.key)}
        <span class="inline-flex items-baseline whitespace-nowrap">
          {#if index > 0}
            <span class="mr-1.5" aria-hidden="true">·</span>
          {/if}
          <span class={entry.tone}>{entry.text}</span>
        </span>
      {/each}
    </p>
    {#if summary.pool}
      <ProviderAverage pool={summary.pool} {now} />
    {/if}
  </div>
{:else}
  <div class="flex min-h-9 items-center gap-3.5">
    {@render identity()}
  </div>
{/if}
