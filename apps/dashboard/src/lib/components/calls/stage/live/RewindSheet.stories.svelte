<script module lang="ts">
  import type { CallTranscriptLine } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { rewindLines } from "$lib/components/calls/room/transcriptBuffer";
  import { STORY_LINES } from "$lib/components/calls/stories/liveFixtures";
  import LiveStoryStage from "./LiveStoryStage.svelte";
  import RewindSheet from "./RewindSheet.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Rewind sheet",
    component: RewindSheet,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet stage(transcript: readonly CallTranscriptLine[])}
  <LiveStoryStage>
    <RewindSheet lines={rewindLines(transcript)} open={true} />
  </LiveStoryStage>
{/snippet}

<Story asChild name="No transcript yet">{@render stage([])}</Story>

<Story asChild name="One line">{@render stage(STORY_LINES.one)}</Story>

<Story asChild name="Five lines">{@render stage(STORY_LINES.five)}</Story>

<Story asChild name="Twenty lines">{@render stage(STORY_LINES.twenty)}</Story>

<Story asChild name="Phone, no transcript yet" globals={PHONE}>{@render stage([])}</Story>

<Story asChild name="Phone, one line" globals={PHONE}>{@render stage(STORY_LINES.one)}</Story>

<Story asChild name="Phone, five lines" globals={PHONE}>{@render stage(STORY_LINES.five)}</Story>

<Story asChild name="Phone" globals={PHONE}>{@render stage(STORY_LINES.twenty)}</Story>
