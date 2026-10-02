<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChainSegmentRowPlayground from "./ChainSegmentRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Rows/Chain segment",
    component: ChainSegmentRowPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Live" args={{ scene: "live" }} />

<Story name="Live, continuing a persisted chain" args={{ scene: "continuing" }} />

<Story name="Completed, collapsed" args={{ scene: "collapsed" }} />

<Story name="Completed, expanded" args={{ scene: "expanded" }} />

<Story name="Expanding while loading" args={{ scene: "loading" }} />

<Story name="Items failed to load" args={{ scene: "error" }} />

<Story name="Empty chain" args={{ scene: "empty" }} />

<Story name="Long chain" args={{ scene: "long" }} />
