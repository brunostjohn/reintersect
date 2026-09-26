<script lang="ts">
  import type { TextReactionTarget } from "./types.ts";
  import type { useTextReactionAnchors } from "./useTextReactionAnchors.svelte.ts";
  import { useQuoteFlashLanding } from "./quoteFlash.svelte.ts";
  import TextReactionDrawer from "./TextReactionDrawer.svelte";
  import TextReactionPopover from "./TextReactionPopover.svelte";

  interface Props {
    anchors: ReturnType<typeof useTextReactionAnchors>;
    target: TextReactionTarget;
    live: boolean;
  }

  const { anchors, target, live }: Props = $props();

  useQuoteFlashLanding(() => ({ anchors, source: { kind: target.kind, id: target.id } }));
</script>

{#if live}
  <TextReactionPopover {anchors} {target} />
  <TextReactionDrawer {anchors} {target} />
{/if}
