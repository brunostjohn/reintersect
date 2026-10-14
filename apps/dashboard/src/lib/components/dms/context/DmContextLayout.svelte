<script module lang="ts">
  const CHAT_MIN_PERCENT = 40;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { DmContextPlacement } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn, Drawer, IsPhone, Resizable } from "@reintersect/ui";
  import { untrack } from "svelte";
  import PaneMotionGroup from "$lib/components/agents/panel/PaneMotionGroup.svelte";
  import {
    PaneMotion,
    paneGroupContentWidth,
  } from "$lib/components/agents/panel/paneMotion.svelte";
  import { DM_CONTEXT_MAX_PERCENT, DM_CONTEXT_MIN_PERCENT } from "./dmContextOpen.svelte";

  interface Props {
    enabled: boolean;
    open: boolean;
    size: number;
    onsize: (size: number) => void;
    onclose: () => void;
    pane: Snippet<[DmContextPlacement]>;
    children: Snippet;
  }

  const { enabled, open, size, onsize, onclose, pane, children }: Props = $props();

  const isPhone = new IsPhone();
  const motion = new PaneMotion();

  let sidePane = $state<ReturnType<typeof Resizable.Pane> | null>(null);
  let sideElement = $state<HTMLElement | null>(null);
  let shown = $state(untrack(() => open));

  const sideMounted = $derived(enabled && !isPhone.current);
  const sideDefaultSize = $derived.by(() => {
    const mounted = sideMounted;

    return untrack(() => (mounted && open ? size : 0));
  });
  const laidOut = $derived(sidePane !== null && sidePane.getSize() !== undefined);

  const rememberLayout = (layout: number[]) => {
    const [, sideSize] = layout;

    if (sideSize !== undefined && sideSize > 0) onsize(sideSize);
  };

  const closeFromHandle = () => {
    if (open) onclose();
  };

  $effect(() => {
    const side = sidePane;
    const element = sideElement;
    const wantsOpen = open;

    if (side === null || element === null || !laidOut) return;

    untrack(() => {
      if (wantsOpen && side.isCollapsed()) {
        const target = size;

        side.expand();
        side.resize(target);
        motion.start("open", (paneGroupContentWidth(element) * target) / 100);
      }

      if (!(wantsOpen || side.isCollapsed())) {
        motion.start("close", element.getBoundingClientRect().width);
        side.collapse();
      }
    });
  });

  $effect(() => {
    if (open) shown = true;
    else if (motion.direction === undefined && !isPhone.current) shown = false;
  });
</script>

<PaneMotionGroup {motion} onLayoutChange={rememberLayout} class="min-h-0">
  <Resizable.Pane
    order={1}
    defaultSize={100 - sideDefaultSize}
    minSize={CHAT_MIN_PERCENT}
    class="relative min-w-0"
  >
    {@render children()}
  </Resizable.Pane>

  {#if sideMounted}
    <Resizable.Handle
      aria-label={m.dm_context_resize_handle()}
      tabindex={open ? 0 : -1}
      class={cn(
        "bg-border/70 transition-colors hover:bg-border data-[active]:bg-border",
        !open && "pointer-events-none bg-transparent",
      )}
    />
    <Resizable.Pane
      bind:this={sidePane}
      bind:ref={sideElement}
      order={2}
      collapsible
      collapsedSize={0}
      defaultSize={sideDefaultSize}
      minSize={DM_CONTEXT_MIN_PERCENT}
      maxSize={DM_CONTEXT_MAX_PERCENT}
      onCollapse={closeFromHandle}
      class="relative min-w-0 overflow-hidden"
      data-dm-context-pane=""
    >
      {#if shown}
        <div
          class="absolute inset-y-0 left-0 flex"
          style:width={motion.contentWidth === undefined ? "100%" : `${motion.contentWidth}px`}
          data-pane-motion-host=""
        >
          {@render pane("side")}
        </div>
      {/if}
    </Resizable.Pane>
  {/if}
</PaneMotionGroup>

{#if enabled && isPhone.current}
  <Drawer.Root
    {open}
    onOpenChange={(next) => {
      if (!next) onclose();
    }}
    fixed
    shouldScaleBackground={false}
  >
    <Drawer.Content
      hideHandle
      class="mt-0 h-full max-h-full rounded-none border-0 bg-background"
      data-dm-context-drawer=""
    >
      {#if shown}
        {@render pane("drawer")}
      {/if}
    </Drawer.Content>
  </Drawer.Root>
{/if}
