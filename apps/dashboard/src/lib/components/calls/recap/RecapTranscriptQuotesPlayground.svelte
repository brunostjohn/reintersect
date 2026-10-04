<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { RecapStorySelection } from "./recapQuoteFixtures";
  import { RecapListViewport, RecapSummary, RecapTranscriptRow } from "@reintersect/recap-svelte";
  import { recapCopy } from "@reintersect/recap-svelte/clipboard";
  import {
    RECAP_SUMMARY_FIXTURES,
    recapCallFixture,
    recapTranscriptFixture,
  } from "@reintersect/recap-svelte/fixtures";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { Toaster } from "svelte-sonner";
  import RecapSelectionToolbar from "./RecapSelectionToolbar.svelte";
  import { recapClipsClipboardPayload } from "./recapClipboard";
  import {
    RECAP_QUOTE_PEOPLE,
    recapQuoteClipOptions,
    selectRecapWords,
  } from "./recapQuoteFixtures";

  interface Props {
    select?: RecapStorySelection;
    pinnedTranscriptVersion?: number;
    onReply?: (node: JSONContent) => void;
    readOnly?: boolean;
  }

  const {
    select,
    pinnedTranscriptVersion,
    onReply = () => undefined,
    readOnly = false,
  }: Props = $props();

  const SETTLE_MS = 120;

  const SUMMARY_TRANSCRIPT_VERSION = 3;
  const { segments } = recapTranscriptFixture;
  const call = recapCallFixture();
  const summary = RECAP_SUMMARY_FIXTURES.decide;
  const times = new Map<number, number>();
  const historicalTranscript = $derived(
    pinnedTranscriptVersion !== undefined && pinnedTranscriptVersion !== SUMMARY_TRANSCRIPT_VERSION,
  );
  const clipOptions = () => recapQuoteClipOptions(pinnedTranscriptVersion);

  setIsPhoneContext();

  let frame = $state<HTMLDivElement>();

  $effect(() => {
    const element = frame;
    const words = select;

    if (element === undefined || words === undefined) return;

    const timer = setTimeout(() => {
      if (!selectRecapWords(element, words)) return;

      document.dispatchEvent(new Event("selectionchange"));
    }, SETTLE_MS);

    return () => clearTimeout(timer);
  });
</script>

<Tooltip.Provider delayDuration={700}>
  <div
    bind:this={frame}
    data-testid="recap-transcript-copy-surface"
    {@attach recapCopy(clipOptions, ({ clips, call, text }) =>
      recapClipsClipboardPayload({ clips, call, text, historicalTranscript }))}
    class="flex h-[min(34rem,calc(100dvh-2rem))] w-[min(28rem,calc(100vw-2rem))] flex-col bg-background px-4 pb-4 pt-10 text-foreground"
  >
    {#if select === "summary"}
      <div class="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
        <RecapSummary {call} {summary} {times} />
      </div>
    {:else}
      <RecapListViewport kind="transcript" class="-mx-2">
        {#each segments as segment, index (segment.id)}
          <RecapTranscriptRow
            {segment}
            previous={segments[index - 1]}
            person={RECAP_QUOTE_PEOPLE.get(segment.participantId)}
          />
        {/each}
      </RecapListViewport>
    {/if}
  </div>
  <RecapSelectionToolbar
    root={frame}
    {clipOptions}
    {historicalTranscript}
    onReply={readOnly ? undefined : onReply}
  />
</Tooltip.Provider>

<Toaster />
