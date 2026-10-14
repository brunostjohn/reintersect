<script lang="ts">
  import type { Snippet } from "svelte";
  import type { SidebarResizeVia } from "$lib/analytics/types";
  import { m } from "@reintersect/copy/messages";
  import { IsTabletOrBelow, Resizable } from "@reintersect/ui";
  import { innerWidth } from "svelte/reactivity/window";
  import { analytics } from "$lib/analytics";
  import { useSidebarLayout } from "$lib/preferences/sidebarLayout.svelte";
  import { sidebarPaneSizes, sidebarWidthFromSize } from "./paneLayout.ts";

  interface Props {
    sidebar: Snippet;
    children: Snippet;
  }

  const { sidebar, children }: Props = $props();

  const RESIZE_KEYS = new Set(["ArrowLeft", "ArrowRight", "Home", "End"]);

  const layout = useSidebarLayout();
  const isTabletOrBelow = new IsTabletOrBelow();

  let measuredWidth = $state(0);

  const groupWidth = $derived(measuredWidth > 0 ? measuredWidth : (innerWidth.current ?? 0));
  const sizes = $derived(sidebarPaneSizes({ width: layout.width, groupWidth }));

  const previewLayout = (sizesByPane: number[]) => {
    const [size, rest] = sizesByPane;

    if (size === undefined || rest === undefined || groupWidth <= 0) return;

    layout.previewWidth(sidebarWidthFromSize({ size, groupWidth }));
  };

  const capture = (width: number | null, via: SidebarResizeVia) => {
    if (width !== null) analytics.capture("sidebar_resized", { width, via });
  };

  const commitDrag = (dragging: boolean) => {
    if (!dragging) capture(layout.commitWidth(), "drag");
  };

  const commitKeyboard = (event: KeyboardEvent) => {
    if (RESIZE_KEYS.has(event.key)) capture(layout.commitWidth(), "keyboard");
  };

  const reset = () => capture(layout.resetWidth(), "reset");
</script>

<div class="flex h-full min-h-0 w-full min-w-0" bind:clientWidth={measuredWidth}>
  {#if isTabletOrBelow.current}
    {@render sidebar()}
  {/if}
  <Resizable.PaneGroup
    direction="horizontal"
    keyboardResizeBy={sizes.keyboardStep}
    onLayoutChange={previewLayout}
    class="min-w-0"
  >
    {#if !isTabletOrBelow.current}
      <Resizable.Pane
        order={1}
        defaultSize={sizes.size}
        minSize={sizes.min}
        maxSize={sizes.max}
        class="min-w-0"
        data-sidebar-pane=""
      >
        {@render sidebar()}
      </Resizable.Pane>
      <Resizable.Handle
        aria-label={m.sidebar_resize_handle()}
        aria-orientation="vertical"
        onDraggingChange={commitDrag}
        onkeyup={commitKeyboard}
        ondblclick={reset}
        class="z-20 bg-border transition-colors duration-150 after:-left-0.5 after:w-2 after:translate-x-0 hover:bg-muted-foreground/40 focus-visible:ring-2 focus-visible:ring-offset-0 data-[active=pointer]:bg-muted-foreground/40 desktop:bg-transparent desktop:hover:bg-muted-foreground/25 desktop:data-[active=pointer]:bg-muted-foreground/25"
      />
    {/if}
    <Resizable.Pane order={2} defaultSize={100 - sizes.size} class="min-w-0">
      {@render children()}
    </Resizable.Pane>
  </Resizable.PaneGroup>
</div>
