<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import AudioUnblockNotice from "./AudioUnblockNotice.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Audio unblock notice",
    component: AudioUnblockNotice,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Blocked">
  <CallStoryFrame class="flex h-40 items-start justify-center p-6">
    <AudioUnblockNotice onStartAudio={() => undefined} />
  </CallStoryFrame>
</Story>
