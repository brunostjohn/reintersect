<script lang="ts">
  import type { TextReactionTarget } from "./types.ts";
  import type { useTextReactionAnchors } from "./useTextReactionAnchors.svelte.ts";
  import SelectionToolbar from "./SelectionToolbar.svelte";
  import TextReactionDrawer from "./TextReactionDrawer.svelte";
  import TextReactionPopover from "./TextReactionPopover.svelte";

  interface Props {
    anchors: ReturnType<typeof useTextReactionAnchors>;
    target: TextReactionTarget;
  }

  const { anchors, target }: Props = $props();
</script>

<TextReactionPopover {anchors} {target} />
<TextReactionDrawer {anchors} {target} />
<SelectionToolbar />
