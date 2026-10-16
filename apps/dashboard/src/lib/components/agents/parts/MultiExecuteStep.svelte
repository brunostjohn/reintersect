<script lang="ts">
  import type { IntegrationRequestView } from "$lib/components/agents/integrations/types";
  import type { PartActivity as Activity } from "./activity";
  import type { ConnectorItemView, MultiExecuteScope, PartByType } from "./types";
  import type { WebSearchSource } from "./webSearchSources";
  import { InteractiveCodeBlock } from "@reintersect/tiptap-svelte";
  import { Option, Predicate } from "effect";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import IntegrationRequestCard from "$lib/components/agents/integrations/IntegrationRequestCard.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import ChainStep from "./ChainStep.svelte";
  import { createCollapsiblePresence } from "./collapsiblePresence.svelte";
  import { isOngoingItem, isWaitingItem } from "./connectorItems";
  import { useChainItemDetail, useChainItemDetailPrefetch } from "./itemDetail";
  import { scopedFullOutput, scopedStoredOutput } from "./multiExecuteDetail";
  import PartActivity from "./PartActivity.svelte";
  import StepDetailFailure from "./StepDetailFailure.svelte";
  import StoredOutputState from "./StoredOutputState.svelte";
  import StoredOutputSummary from "./StoredOutputSummary.svelte";
  import { storedToolOutputOf } from "./storedToolOutput";
  import TruncatedItemOutput from "./TruncatedItemOutput.svelte";
  import WebSearchSources from "./WebSearchSources.svelte";

  interface Props {
    part: PartByType<"tool-ExecuteConnectorTools">;
    partIndex: number;
    activity: Activity;
    calls: MultiExecuteScope;
    sources: ReadonlyArray<WebSearchSource>;
    isLast: boolean;
    shimmer: boolean;
    item?: ConnectorItemView;
    request?: IntegrationRequestView;
    disclosureKey?: string;
  }

  const {
    part,
    partIndex,
    activity,
    calls,
    sources,
    isLast,
    shimmer,
    item,
    request,
    disclosureKey,
  }: Props = $props();

  const outputOf = (value: unknown) =>
    Predicate.hasProperty(value, "output") ? value.output : undefined;

  const disclosure = useDisclosure(() => disclosureKey);
  const intent = usePrefetchIntent();

  const settledItem = $derived(item === undefined || !(isOngoingItem(item) || isWaitingItem(item)));
  const expandable = $derived(
    settledItem &&
      part.state === "output-available" &&
      (!("hasDetail" in part) || part.hasDetail === true),
  );
  const wantOpen = $derived(expandable && (disclosure.intent ?? false));
  const presence = createCollapsiblePresence(() => wantOpen);
  const detail = useChainItemDetail(() => ({
    partIndex,
    enabled: wantOpen || presence.present,
  }));

  useChainItemDetailPrefetch(() => ({ partIndex, active: expandable && intent.active }));

  const summary = $derived(
    Option.getOrUndefined(
      Option.flatMap(Option.fromNullable(detail.stored), (stored) =>
        Option.flatMap(storedToolOutputOf(outputOf(stored.part)), (view) =>
          scopedStoredOutput(view, calls),
        ),
      ),
    ),
  );
  const fullPart = $derived(detail.part ?? ("hasDetail" in part ? undefined : part));
  const fullPartOutput = $derived(fullPart === undefined ? undefined : outputOf(fullPart));
  const fullOutput = $derived(
    fullPart === undefined
      ? undefined
      : Option.getOrUndefined(scopedFullOutput(fullPartOutput, calls)),
  );
  const storedStatus = $derived(wantOpen ? detail.stored?.status : undefined);
  const summarized = $derived(detail.stored !== undefined);
  const loading = $derived(detail.status === "loading");
  const failed = $derived(detail.status === "error");
  const open = $derived(wantOpen && (summarized || !(loading || failed)));
  const failureShown = $derived(wantOpen && failed && !summarized);
  const sourcesTrail = $derived(expandable && sources.length > 0);
</script>

{#snippet detailContent()}
  <div data-multi-execute-detail>
    {#if summary}
      <StoredOutputSummary output={summary} sources={sources.length === 0} />
      {#if storedStatus}
        <StoredOutputState status={storedStatus} onRetry={detail.retry} class="mt-2" />
      {/if}
    {:else if fullOutput}
      <InteractiveCodeBlock language={fullOutput.language} content={fullOutput.content} />
    {/if}
    {#if item?.truncated}
      <TruncatedItemOutput {partIndex} truncated={item.truncated} partOutput={fullPartOutput} />
    {/if}
  </div>
{/snippet}

{#snippet trailingContent()}
  {#if sourcesTrail}
    <div class="-mt-0.5">
      <WebSearchSources {sources} />
    </div>
  {/if}
  {#if request}
    <div class={sourcesTrail ? "pt-2" : undefined} data-execute-item-request>
      <IntegrationRequestCard integration={request} />
    </div>
  {/if}
{/snippet}

<ChainStep
  isLast={isLast && !failureShown}
  {expandable}
  detail={detailContent}
  {open}
  onOpenChange={() => disclosure.set(!wantOpen)}
  busy={wantOpen && loading}
  triggerAttachment={intent.attach}
  trailing={sourcesTrail || request !== undefined ? trailingContent : undefined}
>
  <PartActivity {activity} shimmer={shimmer || storedStatus === "loading"} />
  {#if !expandable && sources.length > 0}
    <div class="col-start-2 mt-1.5">
      <WebSearchSources {sources} />
    </div>
  {/if}
</ChainStep>
<StepDetailFailure failed={failureShown} {isLast} onRetry={detail.retry} />
