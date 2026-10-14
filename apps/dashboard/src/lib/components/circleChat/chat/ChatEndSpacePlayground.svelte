<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { StreamStoryState } from "./streamStoryFixtures";
  import type { StoryTypers } from "./typingStoryFixtures";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import { streamRow } from "$lib/components/circleChat/rows";
  import CircleChatViewSlot from "$lib/components/circleChat/shell/CircleChatViewSlot.svelte";
  import { provideZeroCitationData } from "$lib/components/editor/adapters/citationData";
  import ChatEndSpaceStoryTypers from "./ChatEndSpaceStoryTypers.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { replyTarget } from "./chatStoryFixtures";
  import {
    STREAM_STORY_NOW,
    STREAM_STORY_ROWS,
    STREAM_STORY_TEAM,
    STREAM_STORY_VIEWER,
    streamViewFor,
  } from "./streamStoryFixtures";
  import { STORY_TYPERS, TYPERS_MEMBERS_QUERY, typersMembersView } from "./typingStoryFixtures";

  interface Props {
    state?: StreamStoryState;
    typers?: StoryTypers;
    replying?: boolean;
    theme?: StoryTheme;
  }

  const { state = "populated", typers = "none", replying = false, theme }: Props = $props();

  provideZeroCitationData();

  const CIRCLE = {
    id: STREAM_STORY_TEAM.id,
    slug: STREAM_STORY_TEAM.slug,
    name: "Launch",
    emoji: "🚀",
    external: false,
    teamMembers: [],
  };

  const streamView = $derived(streamViewFor({ state, readThrough: null }));

  const latestEntry = STREAM_STORY_ROWS.at(-1);
  const latest =
    latestEntry === undefined
      ? null
      : streamRow(latestEntry, { viewerId: STREAM_STORY_VIEWER, teamSlug: STREAM_STORY_TEAM.slug });

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "circles.thisCircle") return { current: CIRCLE, details: COMPLETE };
    if (queryName === "circles.myCircles") return { current: [], details: COMPLETE };
    if (queryName === TYPERS_MEMBERS_QUERY) return typersMembersView(args);

    return streamView(queryName, args);
  };
</script>

<ChatStoryProvider
  {viewFor}
  memberId={STREAM_STORY_VIEWER}
  team={STREAM_STORY_TEAM}
  composer
  initialReply={replying && latest?.kind === "message" ? replyTarget(latest) : null}
  {theme}
  width="main"
>
  <ChatEndSpaceStoryTypers cast={STORY_TYPERS.several} initial={STORY_TYPERS[typers]}>
    <div
      class="h-[80vh] min-h-[520px] overflow-hidden rounded-lg border border-border/70"
      data-chat-end-space-story=""
    >
      <CircleChatViewSlot now={STREAM_STORY_NOW} />
    </div>
  </ChatEndSpaceStoryTypers>
</ChatStoryProvider>
