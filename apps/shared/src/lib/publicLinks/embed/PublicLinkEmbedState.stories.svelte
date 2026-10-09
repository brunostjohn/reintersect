<script module lang="ts">
  import type { PublicLinkStateMetaOptions } from "$lib/publicLinks/meta";
  import { PUBLIC_LINK_EMBED_WIDTH } from "@reintersect/effect/schema/permalinkUrls";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PublicLinkEmbedState from "./PublicLinkEmbedState.svelte";

  const { Story } = defineMeta({
    title: "Share/Public link embed state",
    component: PublicLinkEmbedState,
    parameters: { layout: "centered" },
  });

  const LIGHT = { darkMode: { current: "light" } };
</script>

{#snippet frame(state: PublicLinkStateMetaOptions["state"], width = PUBLIC_LINK_EMBED_WIDTH)}
  <div style:width={`${width}px`}><PublicLinkEmbedState {state} /></div>
{/snippet}

<Story name="Missing" asChild>{@render frame("Missing")}</Story>

<Story name="Unavailable" asChild>{@render frame("Unavailable")}</Story>

<Story name="Light mode, unavailable" asChild parameters={LIGHT}>
  {@render frame("Unavailable")}
</Story>

<Story name="Narrow, 320px missing" asChild>{@render frame("Missing", 320)}</Story>
