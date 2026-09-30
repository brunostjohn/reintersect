<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import TickBloom from "./TickBloom.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Tick bloom",
    component: TickBloom,
  });
</script>

<Story asChild name="Blooming">
  <CallStoryFrame class="flex p-8">
    <TickBloom blooming={true} class="scale-[2] text-muted-foreground" />
  </CallStoryFrame>
</Story>

<Story asChild name="At rest">
  <CallStoryFrame class="flex p-8">
    <TickBloom class="scale-[2] text-muted-foreground" />
  </CallStoryFrame>
</Story>
