<script lang="ts">
  import { formatMessagePermalinkHash, personPath } from "@reintersect/effect/schema";
  import { STORY_MESSAGE_RUN_GONE_ATTRIBUTE } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { Array, Option, pipe } from "effect";
  import { createDmChatSurface } from "$lib/components/chatSurface/dmSurface.svelte";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { provideMessageReactions } from "$lib/components/circleChat/chat/messageReactions.svelte";
  import { memberAuthor } from "$lib/components/circleChat/rowLabels";
  import { dmMessageRow } from "$lib/components/dms/chatRows";
  import { ActorAvatar } from "$lib/components/identity";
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
    memberIds: readonly [string, string];
    messageIds: ReadonlyArray<string>;
  }

  const { memberIds, messageIds }: Props = $props();

  const zero = useZero();

  const viewerId = $derived(zero.context?.memberId ?? "");
  const partnerId = $derived(memberIds[0] === viewerId ? memberIds[1] : memberIds[0]);

  provideChatInteraction({
    surface: createDmChatSurface({
      partnerId: () => partnerId,
      writable: () => false,
      extras: () => false,
    }),
  });
  provideMessageReactions();

  const query = useZeroQuery(() =>
    queries.people.dmMessagesByIds({ personId: partnerId, ids: [...messageIds] }),
  );

  const sources = $derived(query.current ?? []);
  const rows = $derived(Array.map(sources, (message) => dmMessageRow(message, { viewerId })));
  const slots = $derived(
    storyRunSlots({
      messageIds,
      rows,
      idOf: ({ messageId }) => messageId,
      complete: query.complete,
    }),
  );
  const partnerMember = $derived(
    pipe(
      Array.findFirst(sources, ({ fromMemberId }) => fromMemberId === partnerId),
      Option.flatMapNullable(({ fromMember }) => fromMember),
      Option.orElse(() =>
        pipe(
          Array.findFirst(sources, ({ toMemberId }) => toMemberId === partnerId),
          Option.flatMapNullable(({ toMember }) => toMember),
        ),
      ),
      Option.getOrNull,
    ),
  );
  const messages = $derived(storyRunMessages(slots));
  const partner = $derived(memberAuthor(partnerMember, { memberId: partnerId, viewerId }));
  const href = $derived(
    pipe(
      Array.head(messages),
      Option.map(
        ({ id }) => `${personPath({ personId: partnerId })}${formatMessagePermalinkHash(id)}`,
      ),
      Option.getOrUndefined,
    ),
  );
</script>

{#if !storyRunGone(slots)}
  <StoryMessageRunFrame
    place={partner.name}
    {href}
    count={messageIds.length}
    settled={storyRunSettled(slots)}
    failed={query.error !== undefined}
    onretry={() => query.refetch()}
  >
    {#snippet glyph()}
      <ActorAvatar identity={partner.identity} sizes="16px" class="size-4" />
    {/snippet}

    <StoryMessageRunMessages {messages} />
  </StoryMessageRunFrame>
{:else}
  <span hidden {...{ [STORY_MESSAGE_RUN_GONE_ATTRIBUTE]: "" }}></span>
{/if}
