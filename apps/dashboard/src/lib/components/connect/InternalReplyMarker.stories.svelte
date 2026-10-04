<script module lang="ts">
  import AppChip from "@reintersect/connect-svelte/components/AppChip";
  import ExternalAuthorSubtitle from "@reintersect/connect-svelte/components/ExternalAuthorSubtitle";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import NewReplyChip from "$lib/components/teams/postView/NewReplyChip.svelte";
  import ReplyMetaPlayground from "$lib/components/teams/postView/ReplyMetaPlayground.svelte";
  import InternalReplyMarker from "./InternalReplyMarker.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Internal reply marker",
    component: InternalReplyMarker,
  });
</script>

<Story
  name="Marker"
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("Internal")).toBeInTheDocument();
  await expect(canvasElement.querySelector("svg")).not.toBeNull();
}}
/>

<Story asChild name="Beside the other qualifier chips">
  <div class="flex flex-col gap-3 bg-background p-6 text-foreground">
    <div class="flex items-center gap-1.5">
      <span class="text-sm font-medium leading-none">Deploy bot</span>
      <AppChip size="row" />
      <span class="text-sm leading-none text-muted-foreground">2m</span>
    </div>
    <div class="flex items-center gap-1.5">
      <span class="text-sm font-medium leading-none">Aaron Boodman</span>
      <ExternalAuthorSubtitle workspaceName="Rocicorp" peerKind="slack" size="row" />
      <span class="text-sm leading-none text-muted-foreground">2m</span>
    </div>
    <div class="flex items-center gap-1.5">
      <span class="text-sm font-medium leading-none">Grace Hopper</span>
      <InternalReplyMarker />
      <span class="text-sm leading-none text-muted-foreground">2m</span>
      <NewReplyChip unread />
    </div>
  </div>
</Story>

<Story asChild name="Internal reply in a shared thread">
  <ReplyMetaPlayground thread="shared" unread="none" />
</Story>

<Story asChild name="Internal thread">
  <ReplyMetaPlayground thread="internal" unread="none" />
</Story>
