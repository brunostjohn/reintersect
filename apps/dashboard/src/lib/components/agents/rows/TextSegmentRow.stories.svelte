<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TextSegmentRowPlayground from "./TextSegmentRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Rows/Text segment",
    component: TextSegmentRowPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Streaming" args={{ scene: "streaming" }} />

<Story name="Settled, with a code block" args={{ scene: "settled" }} />

<Story name="Empty" args={{ scene: "empty" }} />

<Story name="Error, malformed part" args={{ scene: "malformed" }} />
