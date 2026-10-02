<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TurnFooterRowPlayground from "./TurnFooterRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Turn footer",
    component: TurnFooterRowPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading" args={{ source: "none" }} />

<Story name="Copy failed" args={{ textSegments: "error" }} />

<Story name="Empty" args={{ textSegments: "empty" }} />

<Story name="Populated" args={{ reactions: true, attachments: true }} />

<Story name="Copy text still syncing" args={{ textSegments: "loading" }} />

<Story name="Beyond the root window" args={{ source: "footer", reactions: true }} />

<Story name="Active turn" args={{ settled: false, attachments: true }} />

<Story name="Continues below" args={{ continuesBelow: true, attachments: true }} />

<Story name="Before a compaction marker" args={{ compact: true, reactions: true }} />
