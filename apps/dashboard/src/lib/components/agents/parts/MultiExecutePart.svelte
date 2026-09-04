<script lang="ts">
  import type { MultiExecuteRow } from "$lib/components/agents/parts/activity";
  import type { ChainPartProps } from "./types";
  import {
    getConnectedAppsActivity,
    getMultiExecuteActivity,
    getMultiExecuteRows,
    getMultiExecuteToolSlugs,
    getToolUsage,
    getWebSearchActivity,
  } from "$lib/components/agents/parts/activity";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";
  import WebSearchSources from "./WebSearchSources.svelte";
  import { getWebSearchCalls } from "./webSearchSources";

  const { part, isLast, shimmer }: ChainPartProps<"tool-COMPOSIO_MULTI_EXECUTE_TOOL"> = $props();

  const toolSlugs = $derived(getMultiExecuteToolSlugs(part));
  const toolProviders = useToolProviders(() => toolSlugs);
  const usage = $derived(getToolUsage(toolProviders.entries));
  const calls = $derived(getWebSearchCalls(part, toolProviders.entries));
  const rows = $derived(getMultiExecuteRows({ calls, usage, metadataReady: toolProviders.ready }));

  const activityOf = (row: MultiExecuteRow) => {
    if (row.kind === "webSearch")
      return getWebSearchActivity({ state: part.state, call: row.call });
    if (row.kind === "connectedApps") {
      return getConnectedAppsActivity({
        state: part.state,
        totalCalls: usage.connectedAppCalls,
        providers: usage.connectedAppProviders,
      });
    }

    return getMultiExecuteActivity({
      state: part.state,
      totalCalls: toolSlugs.length,
      providers: usage.providers,
      metadataReady: toolProviders.ready,
    });
  };

  const rowKey = (row: MultiExecuteRow) =>
    row.kind === "webSearch" ? `search-${row.call.index}` : row.kind;
</script>

{#each rows as row, index (rowKey(row))}
  {@const rowIsLast = index === rows.length - 1}
  <ChainStep isLast={rowIsLast && isLast}>
    <PartActivity activity={activityOf(row)} shimmer={shimmer && rowIsLast} />
    {#if row.kind === "webSearch" && row.call.sources.length > 0}
      <div class="col-start-2 mt-1.5">
        <WebSearchSources sources={row.call.sources} />
      </div>
    {/if}
  </ChainStep>
{/each}
