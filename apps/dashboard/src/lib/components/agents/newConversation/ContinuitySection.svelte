<script lang="ts">
  import type { ContinuityRow as ContinuityRowType } from "./engine";
  import type { UnfinishedConversation } from "./useSuggestionSignals.svelte";
  import { m } from "@reintersect/copy/messages";
  import { resolve } from "$app/paths";
  import ContinuityRow from "./ContinuityRow.svelte";

  interface Props {
    rows: ReadonlyArray<ContinuityRowType>;
    conversationById: ReadonlyMap<string, UnfinishedConversation>;
    hasMore: boolean;
    onOpen: (row: ContinuityRowType, position: number) => void;
    onDismiss: (row: ContinuityRowType, position: number) => void;
  }

  const { rows, conversationById, hasMore, onOpen, onDismiss }: Props = $props();
</script>

<section class="flex flex-col gap-3">
  <div class="flex items-baseline justify-between gap-4 px-1">
    <h2 class="text-[13px] font-medium text-muted-foreground">
      {m.agents_continuity_heading()}
    </h2>
    {#if hasMore}
      <a
        href={resolve("/agents/all")}
        class="text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm"
      >
        {m.agents_continuity_see_all()}
      </a>
    {/if}
  </div>

  <div class="divide-y overflow-clip rounded-xl border">
    {#each rows as row, position (row.conversationId)}
      {@const conversation = conversationById.get(row.conversationId)}
      {#if conversation !== undefined}
        <ContinuityRow {row} {conversation} {position} {onOpen} {onDismiss} />
      {/if}
    {/each}
  </div>
</section>
