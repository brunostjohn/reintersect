<script module lang="ts">
  import type { CallRewindLine } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { CAPTION_TURNS } from "$lib/components/calls/stories/captionFixtures";
  import CallCaptions from "./CallCaptions.svelte";
  import CallCaptionsPlayground from "./CallCaptionsPlayground.svelte";
  import LiveStoryStage from "./LiveStoryStage.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Captions",
    component: CallCaptions,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet stage(turn: CallRewindLine)}
  <LiveStoryStage><CallCaptions {turn} /></LiveStoryStage>
{/snippet}

<Story asChild name="One line">{@render stage(CAPTION_TURNS.oneLine)}</Story>

<Story asChild name="Still hearing">{@render stage(CAPTION_TURNS.stillHearing)}</Story>

<Story asChild name="Long turn rolls up">{@render stage(CAPTION_TURNS.long)}</Story>

<Story asChild name="Long speaker name">{@render stage(CAPTION_TURNS.longName)}</Story>

<Story asChild name="Unbroken link">{@render stage(CAPTION_TURNS.unbroken)}</Story>

<Story asChild name="Speaker changes"><CallCaptionsPlayground /></Story>

<Story asChild name="Phone" globals={PHONE}>{@render stage(CAPTION_TURNS.oneLine)}</Story>

<Story asChild name="Phone, long turn" globals={PHONE}>{@render stage(CAPTION_TURNS.long)}</Story>

<Story asChild name="Phone, speaker changes" globals={PHONE}><CallCaptionsPlayground /></Story>
