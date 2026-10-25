<script lang="ts">
  import type { ConversationsPageProps } from "$lib/components/replica/types";
  import Board from "$lib/components/replica/board/Board.svelte";
  import { TARGETS } from "$lib/components/replica/targets";
  import ConversationsHead from "./ConversationsHead.svelte";
  import ConversationsTable from "./ConversationsTable.svelte";

  const {
    cards,
    compact,
    viewer = "maya",
    scroll = 0,
    display = "board",
    menu = null,
  }: ConversationsPageProps = $props();
</script>

<section
  class={compact ? "flex flex-1 flex-col" : "flex h-full min-h-0 flex-col"}
  data-circle-conversations=""
  data-conversations-layout={display}
  data-demo={TARGETS.conversations}
>
  <ConversationsHead {cards} {compact} {viewer} {display} {menu} />

  <div class={compact ? "relative flex flex-1 flex-col" : "relative min-h-0 flex-1"}>
    {#if display === "board"}
      <Board {cards} {compact} {viewer} {scroll} />
    {:else}
      <ConversationsTable {cards} {compact} {viewer} />
    {/if}
  </div>
</section>
