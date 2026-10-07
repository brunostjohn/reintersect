<script lang="ts">
  import type { PartActivity as Activity } from "./activity";
  import type { MultiExecuteScope, PartByType } from "./types";
  import type { WebSearchSource } from "./webSearchSources";
  import { InteractiveCodeBlock } from "@reintersect/tiptap-svelte";
  import { Option, Predicate } from "effect";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import ChainStep from "./ChainStep.svelte";
  import { createCollapsiblePresence } from "./collapsiblePresence.svelte";
  import { useChainItemDetail, useChainItemDetailPrefetch } from "./itemDetail";
  import { scopedFullOutput, scopedStoredOutput } from "./multiExecuteDetail";
  import PartActivity from "./PartActivity.svelte";
  import StepDetailFailure from "./StepDetailFailure.svelte";
  import StoredOutputState from "./StoredOutputState.svelte";
  import StoredOutputSummary from "./StoredOutputSummary.svelte";
  import { storedToolOutputOf } from "./storedToolOutput";
  import WebSearchSources from "./WebSearchSources.svelte";

  interface Props {
    part: PartByType<"tool-ExecuteConnectorTools">;
    partIndex: number;
    activity: Activity;
    calls: MultiExecuteScope;
    sources: ReadonlyArray<WebSearchSource>;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { part, partIndex, activity, calls, sources, isLast, shimmer, disclosureKey }: Props =
    $props();

  const outputOf = (value: unknown) =>
    Predicate.hasProperty(value, "output") ? value.output : undefined;

  const disclosure = useDisclosure(() => disclosureKey);
  const intent = usePrefetchIntent();

  const expandable = $derived(
    part.state === "output-available" && (!("hasDetail" in part) || part.hasDetail === true),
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
  const fullOutput = $derived(
    fullPart === undefined
      ? undefined
      : Option.getOrUndefined(scopedFullOutput(outputOf(fullPart), calls)),
  );
  const storedStatus = $derived(wantOpen ? detail.stored?.status : undefined);
  const summarized = $derived(detail.stored !== undefined);
  const loading = $derived(detail.status === "loading");
  const failed = $derived(detail.status === "error");
  const open = $derived(wantOpen && (summarized || !(loading || failed)));
  const failureShown = $derived(wantOpen && failed && !summarized);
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
  </div>
{/snippet}

{#snippet sourceChips()}
  <div class="-mt-0.5">
    <WebSearchSources {sources} />
  </div>
{/snippet}

<ChainStep
  isLast={isLast && !failureShown}
  {expandable}
  detail={detailContent}
  {open}
  onOpenChange={() => disclosure.set(!wantOpen)}
  busy={wantOpen && loading}
  triggerAttachment={intent.attach}
  trailing={expandable && sources.length > 0 ? sourceChips : undefined}
>
  <PartActivity {activity} shimmer={shimmer || storedStatus === "loading"} />
  {#if !expandable && sources.length > 0}
    <div class="col-start-2 mt-1.5">
      <WebSearchSources {sources} />
    </div>
  {/if}
</ChainStep>
<StepDetailFailure failed={failureShown} {isLast} onRetry={detail.retry} />
