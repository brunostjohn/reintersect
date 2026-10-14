<script lang="ts">
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import ChatStoryRows from "$lib/components/circleChat/chat/ChatStoryRows.svelte";
  import { MOVED_STREAM_ROWS, MOVED_STREAM_STARTS } from "./movedStoryFixtures";

  interface Props {
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const { theme, width = "main" }: Props = $props();
</script>

<ChatStoryProvider {theme} {width}>
  <div class="mx-auto flex w-full max-w-3xl flex-col pb-6" data-moved-stream-story="">
    <ChatStoryRows rows={MOVED_STREAM_ROWS} starts={MOVED_STREAM_STARTS} />
  </div>
</ChatStoryProvider>
