<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PostResourcesPlayground from "./PostResourcesPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Conversation/Post resource row",
    parameters: { layout: "fullscreen" },
  });

  const RESOURCE = {
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1612",
    url: "https://github.com/reintersect/dashboard/pull/1612",
    title: "Keep the replica lag alarm under two minutes",
    state: "open",
  };
</script>

<Story name="Populated">
  <PostResourcesPlayground linked={[RESOURCE]} canManage />
</Story>

<Story name="Unsynced">
  <PostResourcesPlayground linked={[{ ...RESOURCE, synced: false }]} />
</Story>

<Story name="Empty">
  <PostResourcesPlayground />
</Story>
