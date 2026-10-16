<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import LabelControlScope from "#svelte/nodes/blockUi/primitives/LabelControlScope.svelte";
  import {
    BLOCK_UI_FOCUS_RING_CLASS,
    BLOCK_UI_TYPE,
  } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import Time from "#svelte/nodes/blockUi/text/time/Time.svelte";
  import { BLOCK_UI_QUOTE_CLASS } from "#svelte/nodes/blockUi/text/visual.ts";

  interface Props {
    by?: string;
    at?: string;
    href?: string;
    estimateText?: string;
    children?: Snippet;
  }

  const { by, at, href, estimateText, children }: Props = $props();
</script>

{#snippet credit()}
  {#if by}
    <BlockUiLabel labelRole="meta" text={by} class="font-medium text-foreground/85" />
  {/if}
  {#if by && at}
    <span aria-hidden="true">·</span>
  {/if}
  {#if at}
    <Time datetime={at} format="datetime" />
  {/if}
  {#if !(by || at)}
    <span>{m.integration_blocks_frame_quote_source()}</span>
  {/if}
  {#if href}
    <span class="sr-only">{m.common_a11y_opens_in_new_tab()}</span>
  {/if}
{/snippet}

<figure data-type="uiQuote" class="m-0 flex min-w-0 flex-col gap-1.5">
  <blockquote class={[BLOCK_UI_QUOTE_CLASS, BLOCK_UI_TYPE.body]}>
    <BlockUiLabel labelRole="quote" as="div" {estimateText}>{@render children?.()}</BlockUiLabel>
  </blockquote>
  {#if by || at || href}
    <figcaption
      class={["flex min-w-0 flex-wrap items-center gap-x-1.5 ps-3.5", BLOCK_UI_TYPE.meta]}
    >
      {#if href}
        <a
          {href}
          target="_blank"
          rel="noopener noreferrer"
          class={[
            "-mx-1 inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-1.5 rounded-md px-1 text-inherit no-underline decoration-foreground/30 underline-offset-[3px] hover:underline",
            BLOCK_UI_FOCUS_RING_CLASS,
          ]}
        >
          <LabelControlScope>{@render credit()}</LabelControlScope>
        </a>
      {:else}
        {@render credit()}
      {/if}
    </figcaption>
  {/if}
</figure>
