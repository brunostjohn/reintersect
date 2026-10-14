<script lang="ts">
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { DmCirclesState } from "$lib/components/dms/dmExtrasStoryFixtures";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import {
    DM_MOVE_LONG_PREVIEW,
    DM_MOVE_PREVIEW,
    dmCirclesView,
  } from "$lib/components/dms/dmExtrasStoryFixtures";
  import {
    DM_STORY_NOW,
    DM_STORY_PARTNER,
    DM_STORY_VIEWER,
  } from "$lib/components/dms/dmStoryFixtures";
  import MoveToCircleDialog from "./MoveToCircleDialog.svelte";

  interface Props {
    circles?: DmCirclesState;
    preview?: "short" | "long";
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const { circles = "ready", preview = "short", theme, width = "main" }: Props = $props();

  let open = $state(true);
  let sent = $state(0);

  const lines = $derived(preview === "long" ? DM_MOVE_LONG_PREVIEW : DM_MOVE_PREVIEW);
</script>

<ChatStoryProvider
  viewFor={(queryName) =>
    queryName === "dmContext.sharedCircles"
      ? dmCirclesView(circles)
      : { current: undefined, details: COMPLETE }}
  memberId={DM_STORY_VIEWER.id}
  {theme}
  {width}
>
  <div class="h-[70vh] min-h-[480px]" data-move-dialog-story="" data-move-dialog-sent={sent}>
    {#key circles}
      <MoveToCircleDialog
        bind:open
        partnerId={DM_STORY_PARTNER.id}
        partnerName={DM_STORY_PARTNER.user.firstName}
        {lines}
        now={DM_STORY_NOW}
        onsent={() => {
          sent += 1;
          open = false;
        }}
      />
    {/key}
  </div>
</ChatStoryProvider>
