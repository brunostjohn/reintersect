<script lang="ts">
  import type { CallQuoteDraft } from "$lib/components/teams/postView/quoteHandoff";
  import type { RecapStorySelection } from "./recapQuoteFixtures";
  import { RecapListViewport, RecapTranscriptRow } from "@reintersect/recap-svelte";
  import { recapCopy } from "@reintersect/recap-svelte/clipboard";
  import { recapTranscriptFixture } from "@reintersect/recap-svelte/fixtures";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { Toaster } from "svelte-sonner";
  import RecapSelectionToolbar from "./RecapSelectionToolbar.svelte";
  import {
    RECAP_QUOTE_CALL_ID,
    RECAP_QUOTE_PEOPLE,
    RECAP_QUOTE_POST_ID,
    RECAP_TIMELINE_ORIGIN_MS,
    recapQuoteClipOptions,
    selectTranscriptWords,
  } from "./recapQuoteFixtures";

  interface Props {
    select?: RecapStorySelection;
    onReply?: (draft: CallQuoteDraft) => void;
  }

  const { select, onReply = () => undefined }: Props = $props();

  const SETTLE_MS = 120;

  const { segments } = recapTranscriptFixture;

  setIsPhoneContext();

  let frame = $state<HTMLDivElement>();

  $effect(() => {
    const element = frame;
    const words = select;

    if (element === undefined || words === undefined) return;

    const timer = setTimeout(() => {
      if (!selectTranscriptWords(element, words)) return;

      document.dispatchEvent(new Event("selectionchange"));
    }, SETTLE_MS);

    return () => clearTimeout(timer);
  });
</script>

<Tooltip.Provider delayDuration={700}>
  <div
    bind:this={frame}
    {@attach recapCopy(recapQuoteClipOptions)}
    class="flex h-[min(34rem,calc(100dvh-2rem))] w-[min(28rem,calc(100vw-2rem))] flex-col bg-background px-4 pb-4 pt-10 text-foreground"
  >
    <RecapListViewport kind="transcript" class="-mx-2">
      {#each segments as segment, index (segment.id)}
        <RecapTranscriptRow
          {segment}
          previous={segments[index - 1]}
          person={RECAP_QUOTE_PEOPLE.get(segment.participantId)}
        />
      {/each}
    </RecapListViewport>
  </div>
  <RecapSelectionToolbar
    callId={RECAP_QUOTE_CALL_ID}
    postId={RECAP_QUOTE_POST_ID}
    timelineOriginMs={RECAP_TIMELINE_ORIGIN_MS}
    segments={recapTranscriptFixture.segments}
    people={RECAP_QUOTE_PEOPLE}
    clipOptions={recapQuoteClipOptions}
    {onReply}
  />
</Tooltip.Provider>

<Toaster />
