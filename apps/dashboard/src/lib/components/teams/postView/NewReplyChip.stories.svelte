<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import InternalReplyMarker from "$lib/components/connect/InternalReplyMarker.svelte";
  import NewReplyChip from "./NewReplyChip.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/New reply chip",
    component: NewReplyChip,
  });
</script>

<Story
  name="Unread"
  args={{ unread: true }}
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("New")).toBeInTheDocument();
}}
/>

<Story
  name="Read renders nothing"
  args={{ unread: false }}
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).queryByText("New")).not.toBeInTheDocument();
}}
/>

<Story asChild name="Centred with the Internal chip">
  <div class="flex items-center gap-1.5 bg-background p-6 text-foreground">
    <span class="text-sm font-medium leading-none">Grace Hopper</span>
    <InternalReplyMarker />
    <span class="text-sm leading-none text-muted-foreground">22 hours ago</span>
    <NewReplyChip unread />
  </div>
</Story>
