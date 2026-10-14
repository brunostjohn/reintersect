<script lang="ts">
  import type { ViewChatRow, ViewerNeighbour } from "./types";
  import ViewerChatAnchor from "./ViewerChatAnchor.svelte";
  import ViewerChatCall from "./ViewerChatCall.svelte";
  import ViewerChatEntry from "./ViewerChatEntry.svelte";
  import ViewerChatMessage from "./ViewerChatMessage.svelte";
  import { chatConversationView, chatMessageView, chatRowFacts } from "./viewerChat";

  interface Props {
    row: ViewChatRow;
    previous: ViewerNeighbour<ViewChatRow>;
    topic: boolean;
  }

  const { row, previous, topic }: Props = $props();

  const facts = $derived(chatRowFacts(row));
  const before = $derived(
    previous === null || previous === undefined ? previous : chatRowFacts(previous),
  );
  const message = $derived(row.kind === "message" ? chatMessageView(row) : null);
  const conversation = $derived(
    topic && row.kind === "message" && row.conversation !== null
      ? chatConversationView(row.conversation)
      : null,
  );
</script>

<ViewerChatEntry {facts} previous={before} {topic}>
  {#snippet children(grouped)}
    {#if message !== null}
      <ViewerChatMessage {message} {grouped} {conversation} />
    {:else if row.kind === "conversation"}
      <ViewerChatAnchor {row} />
    {:else if row.kind === "call"}
      <ViewerChatCall {row} />
    {/if}
  {/snippet}
</ViewerChatEntry>
