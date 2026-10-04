<script lang="ts">
  import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
  import type { PollSnapshot } from "./types";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { usePollDataAdapter } from "./dataAdapter";
  import LivePoll from "./LivePoll.svelte";
  import PollCard from "./PollCard.svelte";

  interface Props {
    attrs: PollAttrs;
  }

  const { attrs }: Props = $props();

  const interactive = useRichContentInteractive();
  const data = usePollDataAdapter();
  let snapshot = $state<PollSnapshot>();
  const currentSnapshot = $derived(snapshot?.attrs.id === attrs.id ? snapshot : undefined);
  const fallback = $derived(currentSnapshot ?? { attrs, votes: [], closed: false });
</script>

{#if data && interactive.current && attrs.published}
  {#key attrs.id}
    <LivePoll {data} {attrs} fallback={currentSnapshot} onSnapshot={(value) => snapshot = value} />
  {/key}
{:else}
  <PollCard
    snapshot={fallback}
    loading={data !== undefined && !currentSnapshot}
    pending={currentSnapshot?.pending}
  />
{/if}
