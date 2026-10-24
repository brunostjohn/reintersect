<script lang="ts">
  import type { Snippet } from "svelte";
  import { useBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import { HoverEngagement } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import {
    BLOCK_UI_FRAME_CLASS,
    BLOCK_UI_RULE_CLASS,
    BLOCK_UI_SURFACE_CLASS,
  } from "#svelte/nodes/blockUi/frame/visual.ts";
  import {
    BLOCK_UI_FLOW_CLASS,
    BLOCK_UI_INLINE_MARKS_CLASS,
    BLOCK_UI_TYPE,
  } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import IntegrationBlockInactive from "#svelte/nodes/integrationBlock/IntegrationBlockInactive.svelte";
  import BlockAttribution from "./BlockAttribution.svelte";

  interface Props {
    label?: string;
    footer?: Snippet;
    children?: Snippet;
    live?: boolean;
    ref?: HTMLElement;
    onEngage?: () => void;
  }

  let { label, footer, children, live, ref = $bindable(), onEngage }: Props = $props();

  const frame = useBlockUiFrame();

  const attributed = $derived(!frame.bare && frame.attribution?.system !== true);
  const inactive = $derived(frame.bare ? undefined : frame.inactive);

  const hover = new HoverEngagement(() => onEngage?.());

  const engageOnKeyboardFocus = (event: FocusEvent) => {
    if (event.target instanceof Element && event.target.matches(":focus-visible")) onEngage?.();
  };
</script>

<article
  bind:this={ref}
  data-type="uiBlock"
  data-anchor-skip
  data-live={live}
  aria-label={label}
  onpointerenter={onEngage && !live ? hover.enter : undefined}
  onpointerleave={onEngage && !live ? hover.leave : undefined}
  onfocusin={onEngage && !live ? engageOnKeyboardFocus : undefined}
  class={[
    BLOCK_UI_FRAME_CLASS,
    BLOCK_UI_INLINE_MARKS_CLASS,
    !frame.bare && BLOCK_UI_SURFACE_CLASS,
  ]}
>
  <div
    class={[
      BLOCK_UI_FLOW_CLASS,
      "[&>:not([data-space])+:not([data-space])]:mt-3",
      !frame.bare && "px-4 pb-4 pt-3.5",
    ]}
  >
    {@render children?.()}
  </div>
  {#if footer || attributed || inactive}
    <footer
      class={[
        "flex min-w-0 flex-col gap-2 border-t",
        BLOCK_UI_TYPE.meta,
        BLOCK_UI_RULE_CLASS,
        frame.bare ? "mt-3 pt-2.5" : "px-4 py-2.5",
      ]}
    >
      {@render footer?.()}
      {#if attributed}
        <BlockAttribution />
      {/if}
      {#if inactive}
        <IntegrationBlockInactive reason={inactive} app={frame.attribution?.name} />
      {/if}
    </footer>
  {/if}
</article>
