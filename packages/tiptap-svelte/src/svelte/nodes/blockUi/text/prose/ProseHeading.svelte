<script lang="ts">
  import type { Snippet } from "svelte";
  import { headingLevels } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { useBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import { BLOCK_UI_PROSE_HEADING_CLASS } from "#svelte/nodes/blockUi/text/visual.ts";

  interface Props {
    level: 1 | 2 | 3;
    children?: Snippet;
  }

  const { level, children }: Props = $props();

  const frame = useBlockUiFrame();

  const outline = $derived(headingLevels(frame.headingBase).prose(level));
</script>

<svelte:element
  this={`h${outline}`}
  class={BLOCK_UI_PROSE_HEADING_CLASS[level]}
  data-prose-heading={level}
>
  {@render children?.()}
</svelte:element>
