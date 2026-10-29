<script lang="ts">
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import { storyRunGrouped } from "./messageRunSlots";
  import StoryMessageRunRow from "./StoryMessageRunRow.svelte";

  interface Props {
    messages: ReadonlyArray<{ readonly id: string; readonly row: ChatMessageRow }>;
  }

  const { messages }: Props = $props();
</script>

{#each messages as message, index (message.id)}
  <StoryMessageRunRow
    row={message.row}
    grouped={storyRunGrouped(messages[index - 1]?.row, message.row)}
  />
{/each}
