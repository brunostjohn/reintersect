<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import CircleChatList from "./CircleChatList.svelte";
  import {
    STREAM_STORY_NOW,
    STREAM_STORY_TEAM,
    STREAM_STORY_VIEWER,
    streamViewFor,
  } from "./streamStoryFixtures";

  interface Props {
    theme?: StoryTheme;
  }

  const { theme }: Props = $props();

  const viewFor = streamViewFor({ state: "populated", readThrough: null });
</script>

<ChatStoryProvider
  {viewFor}
  memberId={STREAM_STORY_VIEWER}
  team={STREAM_STORY_TEAM}
  {theme}
  width="main"
>
  <div class="h-[85vh] min-h-[520px] overflow-hidden rounded-lg border border-border/70">
    <CircleChatList
      teamId={STREAM_STORY_TEAM.id}
      teamSlug={STREAM_STORY_TEAM.slug}
      now={STREAM_STORY_NOW}
    />
  </div>
</ChatStoryProvider>
