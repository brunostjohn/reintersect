<script lang="ts">
  import type { ChatRow } from "$lib/components/circleChat/types";
  import type { ChatStructure } from "./chatStructure";
  import { Array } from "effect";
  import CircleChatEntry from "./CircleChatEntry.svelte";
  import { chatRowConversationId, chatRowKey, conversationMarks } from "./chatGrouping";
  import { CHAT_STORY_NOW } from "./chatStoryFixtures";
  import { conversationRails, NO_RAIL } from "./chatStructure";

  interface Props {
    rows: ReadonlyArray<ChatRow>;
    starts: ReadonlyArray<string>;
    unreadKey?: string;
    structure?: ChatStructure;
    chipStatus?: boolean;
  }

  const { rows, starts, unreadKey, structure = "inline", chipStatus = true }: Props = $props();

  const items = $derived(
    Array.map(rows, (row) => ({
      key: chatRowKey(row),
      kind: row.kind,
      conversationId: chatRowConversationId(row),
      createdAt: row.createdAt,
      startsConversation: starts.includes(chatRowKey(row)),
    })),
  );
  const marks = $derived(conversationMarks({ provenStart: true, items }));
  const rails = $derived(conversationRails(items));
</script>

{#each rows as row, index (chatRowKey(row))}
  <CircleChatEntry
    {row}
    previous={rows[index - 1]}
    mark={marks.get(chatRowKey(row)) ?? "none"}
    firstUnread={chatRowKey(row) === unreadKey}
    now={CHAT_STORY_NOW}
    {structure}
    {chipStatus}
    rail={rails.get(chatRowKey(row)) ?? NO_RAIL}
  />
{/each}
