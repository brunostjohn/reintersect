<script lang="ts">
  import type { AnchoredReactionSurface } from "./anchoredReactionSurface.svelte.ts";
  import type { TextReactionTarget } from "./types.ts";
  import { useQuoteFlashLanding } from "./quoteFlash.svelte.ts";
  import TextReactionDrawer from "./TextReactionDrawer.svelte";
  import TextReactionPopover from "./TextReactionPopover.svelte";

  interface Props {
    anchors: AnchoredReactionSurface;
    target: TextReactionTarget;
    live: boolean;
  }

  const { anchors, target, live }: Props = $props();

  useQuoteFlashLanding(() => ({ anchors, source: { kind: target.kind, id: target.id } }));
</script>

{#if live}
  <TextReactionPopover {anchors} />
  <TextReactionDrawer {anchors} />
{/if}
