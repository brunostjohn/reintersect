<script lang="ts">
  import type { AnchoredReactionSurface } from "./anchoredReactionSurface.svelte.ts";
  import type { TextReactionTarget } from "./types.ts";
  import SelectionToolbar from "./SelectionToolbar.svelte";
  import TextReactionDrawer from "./TextReactionDrawer.svelte";
  import TextReactionPopover from "./TextReactionPopover.svelte";

  interface Props {
    anchors: AnchoredReactionSurface;
    target: TextReactionTarget;
  }

  const { anchors }: Props = $props();
</script>

<TextReactionPopover {anchors} />
<TextReactionDrawer {anchors} />
<SelectionToolbar />
