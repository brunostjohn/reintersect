<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { StreamStoryState } from "./streamStoryFixtures";
  import type { StoryTypers } from "./typingStoryFixtures";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import CircleChatList from "./CircleChatList.svelte";
  import { STREAM_ATTACHMENT_ROWS } from "./streamAttachmentFixtures";
  import { STREAM_FAR_REPLY_ROWS } from "./streamFarReplyFixtures";
  import { STREAM_MANY_ROWS } from "./streamManyFixtures";
  import {
    STREAM_STORY_NOW,
    STREAM_STORY_ROWS,
    STREAM_STORY_TEAM,
    STREAM_STORY_VIEWER,
    streamEntryIdOf,
    streamViewFor,
  } from "./streamStoryFixtures";
  import { STORY_TYPERS, TYPERS_MEMBERS_QUERY, typersMembersView } from "./typingStoryFixtures";

  interface Props {
    state?: StreamStoryState;
    readThrough?: string | null;
    theme?: StoryTheme;
    width?: "main" | "narrow";
    typers?: StoryTypers;
    rows?: "launch" | "attachments" | "farReply" | "many";
  }

  const {
    state = "populated",
    readThrough = null,
    theme,
    width = "main",
    typers = "none",
    rows = "launch",
  }: Props = $props();

  const ROWS = {
    launch: STREAM_STORY_ROWS,
    attachments: STREAM_ATTACHMENT_ROWS,
    farReply: STREAM_FAR_REPLY_ROWS,
    many: STREAM_MANY_ROWS,
  };

  const viewFor = $derived(
    streamViewFor({
      state,
      readThrough: readThrough === null ? null : streamEntryIdOf(readThrough),
      rows: ROWS[rows],
    }),
  );
</script>

<ChatStoryProvider
  viewFor={(queryName, args) =>
    queryName === TYPERS_MEMBERS_QUERY ? typersMembersView(args) : viewFor(queryName, args)}
  memberId={STREAM_STORY_VIEWER}
  team={STREAM_STORY_TEAM}
  {theme}
  {width}
  typers={STORY_TYPERS[typers]}
>
  <div
    class="h-[70vh] min-h-[480px] overflow-hidden rounded-lg border border-border/70"
    data-chat-list-story=""
  >
    <CircleChatList
      teamId={STREAM_STORY_TEAM.id}
      teamSlug={STREAM_STORY_TEAM.slug}
      now={STREAM_STORY_NOW}
    />
  </div>
</ChatStoryProvider>
