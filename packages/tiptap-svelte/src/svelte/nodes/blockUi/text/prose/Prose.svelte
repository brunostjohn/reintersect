<script lang="ts">
  import type { Snippet } from "svelte";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { BLOCK_UI_PROSE_CLASS } from "#svelte/nodes/blockUi/text/visual.ts";

  interface Props {
    estimateText?: string;
    children?: Snippet;
  }

  const { estimateText, children }: Props = $props();
</script>

<div data-type="uiProse" class="block-ui-prose min-w-0">
  <BlockUiLabel labelRole="prose" as="div" {estimateText} class={BLOCK_UI_PROSE_CLASS}>
    {@render children?.()}
  </BlockUiLabel>
</div>

<style>
  .block-ui-prose {
    container-type: inline-size;
  }

  @container (max-width: 28rem) {
    .block-ui-prose :global(pre),
    .block-ui-prose :global(.code-block-body pre) {
      white-space: pre-wrap;
      word-break: break-word;
    }
  }
</style>
