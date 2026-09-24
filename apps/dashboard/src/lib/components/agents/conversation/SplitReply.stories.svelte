<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SplitReplyPlayground from "./SplitReplyPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Split reply",
    component: SplitReplyPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Split by compaction" />

<Story name="Second half still streaming" args={{ streaming: true }} />

<Story name="One reply" args={{ split: false }} />
