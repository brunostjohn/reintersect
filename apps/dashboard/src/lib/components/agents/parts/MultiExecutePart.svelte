<script lang="ts">
  import type { ChainPartProps, ConnectorItemView, ExecutePartSource } from "./types";
  import { Array, Option } from "effect";
  import { nestedDisclosureKey } from "$lib/components/agents/disclosure";
  import {
    useExecuteApprovals,
    useExecuteRequests,
  } from "$lib/components/agents/integrations/executeRequests.svelte";
  import {
    getMultiExecuteActivity,
    getMultiExecuteToolSlugs,
    getToolUsage,
  } from "$lib/components/agents/parts/activity";
  import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";
  import { getConnectorItemActivity } from "./connectorItemActivity";
  import {
    connectorItemsOf,
    isOngoingItem,
    lacksRequestPayload,
    needsMember,
  } from "./connectorItems";
  import { useChainItemDetail } from "./itemDetail";
  import MultiExecuteStep from "./MultiExecuteStep.svelte";
  import { getWebSearchCalls } from "./webSearchSources";

  const NO_SOURCES: ReadonlyArray<never> = [];
  const NO_ITEMS: ReadonlyArray<ConnectorItemView> = [];
  const WHOLE_OUTPUT = { indices: undefined, whole: true };
  const COMBINED_ROW = "combined";

  interface Props extends ChainPartProps<"tool-ExecuteConnectorTools"> {
    partIndex: number;
    conversationId?: string;
    disclosureKey?: string;
  }

  const { part, partIndex, isLast, shimmer, conversationId, disclosureKey }: Props = $props();

  const approvals = useExecuteApprovals({
    conversationId: () => conversationId,
    toolCallId: () => part.toolCallId,
  });

  const streamed = $derived(connectorItemsOf(part));
  const preliminary = $derived("preliminary" in part && part.preliminary === true);
  const detail = useChainItemDetail(() => ({
    partIndex,
    enabled: approvals.awaitingRow || (preliminary && Array.some(streamed, lacksRequestPayload)),
  }));
  const items = $derived(
    detail.part === undefined ? streamed : connectorItemsOf(detail.part as ExecutePartSource),
  );
  const requests = useExecuteRequests({ approvals, items: () => items });

  const toolSlugs = $derived(getMultiExecuteToolSlugs(part));
  const toolProviders = useToolProviders(() => toolSlugs);
  const usage = $derived(getToolUsage(toolProviders.entries));
  const calls = $derived(getWebSearchCalls(part, toolProviders.entries));
  const combinedActivity = $derived(
    getMultiExecuteActivity({
      state: part.state,
      totalCalls: toolSlugs.length,
      providers: usage.providers,
      metadataReady: toolProviders.ready,
    }),
  );

  const rows = $derived(
    toolProviders.resolved || Array.some(items, needsMember) ? items : NO_ITEMS,
  );

  const providerOf = ({ toolSlug }: ConnectorItemView) =>
    Option.getOrUndefined(
      Option.flatMapNullable(
        Array.findFirst(toolProviders.entries, (entry) => entry.toolSlug === toolSlug),
        ({ metadata }) => metadata,
      ),
    );

  const callOf = ({ index }: ConnectorItemView) =>
    Option.getOrUndefined(Array.findFirst(calls, (call) => call.index === index));
</script>

{#if rows.length === 0}
  <MultiExecuteStep
    {part}
    {partIndex}
    activity={combinedActivity}
    calls={WHOLE_OUTPUT}
    sources={NO_SOURCES}
    {isLast}
    {shimmer}
    disclosureKey={nestedDisclosureKey(disclosureKey, COMBINED_ROW)}
  />
{:else}
  {#each rows as item, index (item.index)}
    {@const rowIsLast = index === rows.length - 1}
    {@const call = callOf(item)}
    <MultiExecuteStep
      {part}
      {partIndex}
      {item}
      activity={getConnectorItemActivity({ item, provider: providerOf(item), call })}
      calls={{ indices: new Set([item.index]), whole: rowIsLast }}
      sources={call?.sources ?? NO_SOURCES}
      request={requests.requestFor(item)}
      isLast={rowIsLast && isLast}
      shimmer={shimmer && isOngoingItem(item)}
      disclosureKey={nestedDisclosureKey(disclosureKey, `item-${item.index}`)}
    />
  {/each}
{/if}
