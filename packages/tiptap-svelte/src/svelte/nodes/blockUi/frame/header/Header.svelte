<script lang="ts">
  import type { Snippet } from "svelte";
  import LabelControlScope from "#svelte/nodes/blockUi/primitives/LabelControlScope.svelte";
  import { BLOCK_UI_FOCUS_RING_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    href?: string;
    title?: string;
    children?: Snippet;
  }

  const { href, title, children }: Props = $props();

  const linked = $derived(href !== undefined && title !== undefined);
</script>

<header
  data-type="uiHeader"
  data-linked={linked ? "" : undefined}
  class={[
    "relative flex min-w-0 items-start gap-2",
    linked && [
      "[&>:not([data-header-link])]:pointer-events-none",
      "[&:has(>a:hover)_[data-type=uiHeaderTitle]]:underline [&_[data-type=uiHeaderTitle]]:decoration-foreground/30 [&_[data-type=uiHeaderTitle]]:underline-offset-[3px]",
    ],
  ]}
>
  {#if linked}
    <a
      {href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={title}
      class={["absolute -inset-x-1.5 -inset-y-1 rounded-md", BLOCK_UI_FOCUS_RING_CLASS]}
      data-header-link
    ></a>
    <LabelControlScope>{@render children?.()}</LabelControlScope>
  {:else}
    {@render children?.()}
  {/if}
</header>
