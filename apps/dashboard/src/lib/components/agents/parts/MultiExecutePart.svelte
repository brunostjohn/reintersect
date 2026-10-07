<script lang="ts">
  import type { MultiExecuteRow } from "$lib/components/agents/parts/activity";
  import type { ChainPartProps } from "./types";
  import { nestedDisclosureKey } from "$lib/components/agents/disclosure";
  import {
    getConnectedAppsActivity,
    getMultiExecuteActivity,
    getMultiExecuteRows,
    getMultiExecuteToolSlugs,
    getToolUsage,
    getWebSearchActivity,
  } from "$lib/components/agents/parts/activity";
  import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";
  import MultiExecuteStep from "./MultiExecuteStep.svelte";
  import { multiExecuteRowScope } from "./multiExecuteDetail";
  import { getWebSearchCalls } from "./webSearchSources";

  const NO_SOURCES: ReadonlyArray<never> = [];

  interface Props extends ChainPartProps<"tool-ExecuteConnectorTools"> {
    partIndex: number;
    disclosureKey?: string;
  }

  const { part, partIndex, isLast, shimmer, disclosureKey }: Props = $props();

  const toolSlugs = $derived(getMultiExecuteToolSlugs(part));
  const toolCount = $derived(
    part.state === "input-streaming" ? 0 : (part.input?.tools ?? []).length,
  );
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
  <MultiExecuteStep
    {part}
    {partIndex}
    activity={activityOf(row)}
    calls={multiExecuteRowScope({ rows, index, toolCount })}
    sources={row.kind === "webSearch" ? row.call.sources : NO_SOURCES}
    isLast={rowIsLast && isLast}
    shimmer={shimmer && rowIsLast}
    disclosureKey={nestedDisclosureKey(disclosureKey, rowKey(row))}
  />
{/each}
