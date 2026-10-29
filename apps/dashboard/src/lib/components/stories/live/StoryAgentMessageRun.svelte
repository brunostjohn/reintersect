<script lang="ts">
  import Bot from "@lucide/svelte/icons/bot";
  import { m } from "@reintersect/copy/messages";
  import { agentConversationPath } from "@reintersect/effect/schema";
  import { STORY_MESSAGE_RUN_GONE_ATTRIBUTE } from "@reintersect/tiptap-svelte";
  import { homeBriefSourceRowsOf, queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { homeSourceViewOf } from "$lib/components/home/homeSources";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import {
    storyRunGone,
    storyRunMessages,
    storyRunSettled,
    storyRunSlots,
  } from "./messageRunSlots";
  import StoryMessageRunAgentRow from "./StoryMessageRunAgentRow.svelte";
  import StoryMessageRunFrame from "./StoryMessageRunFrame.svelte";

  interface Props {
    conversationId: string;
    messageIds: ReadonlyArray<string>;
  }

  const { conversationId, messageIds }: Props = $props();

  const zero = useZero();

  const chatQuery = useZeroQuery(() => queries.ai.conversation({ id: conversationId }));
  const query = useZeroQuery(() =>
    queries.ai.messagesByIds({ conversationId, ids: [...messageIds] }),
  );

  const viewerId = $derived(zero.context?.memberId ?? "");
  const sources = $derived(
    Array.map(homeBriefSourceRowsOf({ messages: [], agentMessages: query.current ?? [] }), (row) =>
      homeSourceViewOf(row, { viewerId, circle: null }),
    ),
  );
  const slots = $derived(
    storyRunSlots({ messageIds, rows: sources, idOf: ({ id }) => id, complete: query.complete }),
  );
  const messages = $derived(storyRunMessages(slots));
  const chat = $derived(chatQuery.current?.id === conversationId ? chatQuery.current : undefined);
  const place = $derived(chat?.title?.trim() || m.common_labels_untitled_conversation());
  const chatKnown = $derived(chat !== undefined || chatQuery.complete);
</script>

{#if !storyRunGone(slots)}
  <StoryMessageRunFrame
    {place}
    href={agentConversationPath({ conversationId })}
    count={messageIds.length}
    settled={chatKnown && storyRunSettled(slots)}
    failed={query.error !== undefined}
    onretry={() => query.refetch()}
  >
    {#snippet glyph()}
      <Bot class="size-3.5 text-foreground/80" />
    {/snippet}

    {#each messages as message (message.id)}
      <StoryMessageRunAgentRow source={message.row} />
    {/each}
  </StoryMessageRunFrame>
{:else}
  <span hidden {...{ [STORY_MESSAGE_RUN_GONE_ATTRIBUTE]: "" }}></span>
{/if}
