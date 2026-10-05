<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DataSegmentRowPlayground from "./DataSegmentRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Rows/Data segment",
    component: DataSegmentRowPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Error" args={{ scene: "error" }} />

<Story name="Partial streamed error" args={{ scene: "partial" }} />

<Story name="Empty streamed error" args={{ scene: "empty" }} />

<Story name="Error, retrying" args={{ scene: "retrying" }} />

<Story name="Error, recovered" args={{ scene: "recovered" }} />

<Story name="Error, Claude Code" args={{ scene: "harnessError" }} />

<Story name="Error, session lost" args={{ scene: "sessionLost" }} />

<Story name="Error, session lost, read-only" args={{ scene: "sessionLostReadOnly" }} />

<Story name="Progress update" args={{ scene: "update" }} />

<Story name="Outcome, complete" args={{ scene: "complete" }} />

<Story name="Outcome, failed" args={{ scene: "failed" }} />
