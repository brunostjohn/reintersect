<script lang="ts">
  import type { StreamStoryState } from "$lib/components/circleChat/chat/streamStoryFixtures";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import { launchWeekCards } from "$lib/components/circleChat/board/boardStoryFixtures";
  import { storyListView } from "$lib/components/circleChat/board/viewStoryState";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import {
    STREAM_STORY_NOW,
    STREAM_STORY_TEAM,
    STREAM_STORY_VIEWER,
    streamEntryIdOf,
    streamViewFor,
  } from "$lib/components/circleChat/chat/streamStoryFixtures";
  import { provideZeroCitationData } from "$lib/components/editor/adapters/citationData";
  import CircleChatViewSlot from "./CircleChatViewSlot.svelte";

  interface Props {
    state?: StreamStoryState;
    readThrough?: string | null;
    theme?: StoryTheme;
    width?: "main" | "narrow";
  }

  const { state = "populated", readThrough = null, theme, width = "main" }: Props = $props();

  provideZeroCitationData();

  const CIRCLE = {
    id: STREAM_STORY_TEAM.id,
    slug: STREAM_STORY_TEAM.slug,
    name: "Launch",
    emoji: "🚀",
    external: false,
    teamMembers: [],
  };

  const streamView = $derived(
    streamViewFor({
      state,
      readThrough: readThrough === null ? null : streamEntryIdOf(readThrough),
    }),
  );

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "circles.thisCircle") return { current: CIRCLE, details: COMPLETE };
    if (queryName === "circles.myCircles") return { current: [], details: COMPLETE };
    if (queryName === "circleChat.conversations") {
      return storyListView(state, launchWeekCards({ statuses: false }).slice(0, 12));
    }

    return streamView(queryName, args);
  };
</script>

<ChatStoryProvider
  {viewFor}
  memberId={STREAM_STORY_VIEWER}
  team={STREAM_STORY_TEAM}
  composer
  {theme}
  {width}
>
  <div
    class="h-[80vh] min-h-[520px] overflow-hidden rounded-lg border border-border/70"
    data-chat-view-story=""
  >
    <CircleChatViewSlot now={STREAM_STORY_NOW} />
  </div>
</ChatStoryProvider>
