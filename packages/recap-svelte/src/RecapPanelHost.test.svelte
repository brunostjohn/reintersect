<script lang="ts">
  import type { RecapPane, RecapPanelControls, RecapPanelOpen, RecapPaneProps } from "./types";
  import RecapDocument from "./RecapDocument.svelte";
  import { recapCallFixture, recapTranscriptFixture } from "./recapFixtures";
  import { segmentTimes } from "./recapModel";

  interface Props {
    initialPane?: RecapPane;
    focusSeq?: number;
    onCite?: (seq: number) => void;
    onPaneChange?: (pane: RecapPane) => void;
    onPanelOpen?: (open: RecapPanelOpen) => void;
  }

  const { initialPane, focusSeq, onCite, onPaneChange, onPanelOpen }: Props = $props();

  const call = recapCallFixture();
  const citeTimes = segmentTimes(recapTranscriptFixture);
</script>

{#snippet actions(panel: RecapPanelControls)}
  <button type="button" onclick={() => panel.open("transcript")}>Menu transcript</button>
  <button type="button" onclick={() => panel.open("chat")}>Menu chat</button>
{/snippet}

{#snippet transcriptPane({ target }: RecapPaneProps)}
  <p data-testid="transcript-list">{target?.key ?? "start"}</p>
{/snippet}

{#snippet chatPane({ target }: RecapPaneProps)}
  <p data-testid="chat-list">{target?.key ?? "start"}</p>
{/snippet}

<RecapDocument
  {call}
  {citeTimes}
  {initialPane}
  {focusSeq}
  pageScroller={null}
  {onCite}
  {onPaneChange}
  {onPanelOpen}
  {actions}
  {transcriptPane}
  {chatPane}
/>
