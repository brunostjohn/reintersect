<script lang="ts">
  import type { RecapCiteContext } from "@reintersect/recap-svelte";
  import type { DebriefCites, DebriefOpenKind } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { RecapMeta } from "@reintersect/recap-svelte";
  import { Array } from "effect";
  import DebriefSourceLink from "./DebriefSourceLink.svelte";

  const SOURCES_SHOWN = 2;

  interface Props {
    cites: DebriefCites;
    cite: RecapCiteContext;
    onopen: (kind: DebriefOpenKind) => void;
  }

  const { cites, cite, onopen }: Props = $props();

  const [shown, hidden] = $derived(Array.splitAt(cites.sources, SOURCES_SHOWN));

  const openTranscript = (seq: number) => {
    onopen("transcript");
    cite.onCite(seq);
  };
</script>

{#snippet sources()}
  {#each shown as source, index (source.key)}
    {#if index > 0}
      <span aria-hidden="true">·</span>
    {/if}
    <DebriefSourceLink {source} {onopen} />
  {/each}
  {#if hidden.length > 0}
    <span aria-hidden="true">·</span>
    <span class="shrink-0" title={Array.map(hidden, ({ description }) => description).join(", ")}>
      {m.calls_recap_debrief_more_sources({ count: hidden.length })}
    </span>
  {/if}
{/snippet}

<RecapMeta
  cites={cites.seqs}
  times={cite.times}
  onCite={openTranscript}
  lead={shown.length > 0 ? sources : undefined}
  class="flex-nowrap"
/>
