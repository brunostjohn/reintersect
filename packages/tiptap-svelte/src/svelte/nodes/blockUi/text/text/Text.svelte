<script lang="ts">
  import type { Snippet } from "svelte";
  import { useFooterText } from "#svelte/nodes/blockUi/frame/footer/footerText.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    muted?: boolean;
    maxLines?: 1 | 2 | 3;
    text?: string;
    children?: Snippet;
  }

  const { muted = false, maxLines, text, children }: Props = $props();

  const footer = useFooterText();
</script>

<div
  data-type="uiText"
  data-muted={muted ? "" : undefined}
  dir="auto"
  class={[
    "min-w-0 break-words",
    footer ? BLOCK_UI_TYPE.meta : BLOCK_UI_TYPE.body,
    muted && "text-tone-neutral",
  ]}
>
  {#if footer}
    <BlockUiLabel labelRole="meta" as="div" {text}>{@render children?.()}</BlockUiLabel>
  {:else if maxLines}
    <BlockUiLabel labelRole="body" {maxLines} as="div" {text}>{@render children?.()}</BlockUiLabel>
  {:else}
    {@render children?.()}
  {/if}
</div>
