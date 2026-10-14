<script lang="ts">
  import type { ChatRow } from "$lib/components/circleChat/types";
  import { Array, Option } from "effect";
  import CircleChatEntry from "$lib/components/circleChat/chat/CircleChatEntry.svelte";
  import {
    chatRowConversationId,
    chatRowKey,
    conversationMarks,
  } from "$lib/components/circleChat/chat/chatGrouping";
  import { CHAT_STORY_NOW } from "$lib/components/circleChat/chat/chatStoryFixtures";
  import { proactiveAnchor } from "./machineRows";
  import ProactiveAnnotation from "./ProactiveAnnotation.svelte";

  interface Props {
    rows: ReadonlyArray<ChatRow>;
  }

  const { rows }: Props = $props();

  const startsConversation = (row: ChatRow, index: number) => {
    const conversationId = chatRowConversationId(row);

    return (
      conversationId !== null &&
      Option.contains(
        Array.findFirstIndex(rows, (other) => chatRowConversationId(other) === conversationId),
        index,
      )
    );
  };

  const marks = $derived(
    conversationMarks({
      provenStart: true,
      items: Array.map(rows, (row, index) => ({
        key: chatRowKey(row),
        kind: row.kind,
        conversationId: chatRowConversationId(row),
        createdAt: row.createdAt,
        startsConversation: startsConversation(row, index),
      })),
    }),
  );
</script>

<div class="flex flex-col pb-3" data-machine-story-rows="">
  {#each rows as row, index (chatRowKey(row))}
    {#if row.kind === "message" && row.proactive}
      <ProactiveAnnotation
        {row}
        proactive={row.proactive}
        anchor={proactiveAnchor({ row, previous: rows[index - 1] })}
      />
    {:else}
      <CircleChatEntry
        {row}
        previous={rows[index - 1]}
        mark={marks.get(chatRowKey(row)) ?? "none"}
        now={CHAT_STORY_NOW}
      />
    {/if}
  {/each}
</div>
