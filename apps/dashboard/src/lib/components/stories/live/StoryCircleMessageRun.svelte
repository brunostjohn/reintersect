<script lang="ts">
  import { chatMessagePath } from "@reintersect/effect/schema";
  import { STORY_MESSAGE_RUN_GONE_ATTRIBUTE } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { Array, Option, pipe } from "effect";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { provideMessageReactions } from "$lib/components/circleChat/chat/messageReactions.svelte";
  import { messageRow } from "$lib/components/circleChat/rows";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import {
    storyRunGone,
    storyRunMessages,
    storyRunSettled,
    storyRunSlots,
  } from "./messageRunSlots";
  import StoryMessageRunFrame from "./StoryMessageRunFrame.svelte";
  import StoryMessageRunMessages from "./StoryMessageRunMessages.svelte";

  interface Props {
    teamId: string;
    messageIds: ReadonlyArray<string>;
  }

  const { teamId, messageIds }: Props = $props();

  const zero = useZero();
  const circleQuery = useZeroQuery(() => queries.circles.byId({ circleId: teamId }));

  const circle = $derived(circleQuery.current?.id === teamId ? circleQuery.current : undefined);
  const teamSlug = $derived(circle?.slug ?? "");

  provideCircleWritable(() => false);
  provideChatInteraction({ teamId: () => teamId, teamSlug: () => teamSlug });
  provideMessageReactions();

  const query = useZeroQuery(() => queries.stories.runMessages({ messageIds: [...messageIds] }));

  const viewerId = $derived(zero.context?.memberId ?? "");
  const rows = $derived(
    Array.map(query.current ?? [], (message) =>
      messageRow(message, { entryId: message.id, viewerId, teamSlug }),
    ),
  );
  const slots = $derived(
    storyRunSlots({
      messageIds,
      rows,
      idOf: ({ messageId }) => messageId,
      complete: query.complete,
    }),
  );
  const messages = $derived(storyRunMessages(slots));
  const circleKnown = $derived(circle !== undefined || circleQuery.complete);
  const href = $derived(
    pipe(
      Option.all([Option.fromNullable(circle), Array.head(messages)]),
      Option.map(([known, { id }]) => chatMessagePath({ teamSlug: known.slug, messageId: id })),
      Option.getOrUndefined,
    ),
  );
</script>

{#if !storyRunGone(slots)}
  <StoryMessageRunFrame
    place={circle?.name ?? ""}
    {href}
    count={messageIds.length}
    settled={circleKnown && storyRunSettled(slots)}
    failed={query.error !== undefined}
    onretry={() => query.refetch()}
  >
    {#snippet glyph()}
      <span class="text-[13px] leading-none">{circle?.emoji ?? ""}</span>
    {/snippet}

    <StoryMessageRunMessages {messages} />
  </StoryMessageRunFrame>
{:else}
  <span hidden {...{ [STORY_MESSAGE_RUN_GONE_ATTRIBUTE]: "" }}></span>
{/if}
