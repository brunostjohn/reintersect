<script module lang="ts">
  export type PanePlacement = "side" | "drawer";

  const SIZE_TOLERANCE = 0.5;

  interface PendingOpen {
    readonly size: number;
    readonly width: number;
  }

  const isTypingTarget = (target: EventTarget | null) =>
    (target instanceof HTMLElement && target.isContentEditable) ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CirclePaneContent, CirclePaneKind } from "./types";
  import { cn, Drawer, IsPhone, Resizable } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import PaneMotionGroup from "$lib/components/agents/panel/PaneMotionGroup.svelte";
  import {
    PaneMotion,
    paneGroupContentWidth,
  } from "$lib/components/agents/panel/paneMotion.svelte";
  import { PANEL_MAX_PERCENT, PANEL_MIN_PERCENT } from "$lib/preferences";
  import { providePaneOpening } from "./paneSettled.svelte";
  import {
    THREAD_PANE_DEFAULT_PERCENT,
    threadPaneDefaultSize,
    useCirclePaneWidths,
  } from "./paneWidth.svelte";

  interface Props {
    content: CirclePaneContent | undefined;
    instant?: boolean;
    canClose?: () => boolean;
    onclose: () => void;
    pane: Snippet<[PanePlacement, CirclePaneContent, (then: () => void) => void]>;
    children: Snippet;
  }

  const {
    content,
    instant = false,
    canClose = () => true,
    onclose,
    pane,
    children,
  }: Props = $props();

  const isPhone = new IsPhone();
  const widths = useCirclePaneWidths();
  const motion = new PaneMotion();

  let threadDefault = $state<number>();
  let resizingByHand = $state(false);

  const sizeFor = (paneKind: CirclePaneKind) =>
    paneKind === "about"
      ? (widths.about.size ?? PANEL_MIN_PERCENT)
      : (widths.conversation.size ?? threadDefault ?? THREAD_PANE_DEFAULT_PERCENT);

  const initialSize = untrack(() => (content === undefined ? 0 : sizeFor(content.kind)));

  let sidePane = $state<ReturnType<typeof Resizable.Pane> | null>(null);
  let sideElement = $state<HTMLElement | null>(null);
  let shown = $state<CirclePaneContent | undefined>(untrack(() => content));
  let pendingOpen = $state.raw<PendingOpen | null>(null);
  let dismissing = $state.raw<(() => void) | null>(null);
  let host = $state<HTMLElement | null>(null);

  providePaneOpening(() => pendingOpen !== null);

  const open = $derived(content !== undefined);
  const kind = $derived(content?.kind);
  const laidOut = $derived(sidePane !== null && sidePane.getSize() !== undefined);
  const hostWidth = $derived.by(() => {
    if (pendingOpen !== null) return `${pendingOpen.width}px`;

    return motion.contentWidth === undefined ? "100%" : `${motion.contentWidth}px`;
  });

  const rememberLayout = (layout: number[]) => {
    const [, size] = layout;

    if (!resizingByHand || kind === undefined || size === undefined || size <= 0) return;

    widths[kind].setSize(size);
  };

  const closeFromHandle = () => {
    if (content !== undefined && dismissing === null) onclose();
  };

  const dismiss = (then: () => void) => {
    const side = sidePane;
    const element = sideElement;

    if (pendingOpen !== null) pendingOpen = null;

    if (
      side === null ||
      element === null ||
      isPhone.current ||
      prefersReducedMotion.current ||
      side.isCollapsed()
    ) {
      then();
      return;
    }

    dismissing = then;
    motion.start("close", element.getBoundingClientRect().width);
    side.collapse();
  };

  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || !open || isPhone.current) return;
    if (isTypingTarget(event.target) || !canClose()) return;

    event.preventDefault();
    dismiss(onclose);
  };

  type SidePane = ReturnType<typeof Resizable.Pane>;

  interface CollapseOptions {
    readonly side: SidePane;
    readonly element: HTMLElement;
    readonly animate: boolean;
  }

  interface ExpandOptions extends CollapseOptions {
    readonly size: number;
  }

  const expandTo = ({ side, element, size, animate }: ExpandOptions) => {
    if (side.isCollapsed()) side.expand();

    side.resize(size);

    if (animate) motion.start("open", (paneGroupContentWidth(element) * size) / 100);
  };

  const collapseFrom = ({ side, element, animate }: CollapseOptions) => {
    pendingOpen = null;
    if (side.isCollapsed() || dismissing !== null) return;

    if (animate) motion.start("close", element.getBoundingClientRect().width);
    side.collapse();
  };

  $effect(() => {
    const side = sidePane;
    const element = sideElement;
    const wanted = kind;

    if (side === null || element === null || !laidOut) return;

    untrack(() => {
      const mounting = threadDefault === undefined;
      const animate = !(mounting || instant);

      if (mounting) threadDefault = threadPaneDefaultSize(paneGroupContentWidth(element));

      if (wanted === undefined) {
        collapseFrom({ side, element, animate });
        return;
      }

      const size = sizeFor(wanted);
      const collapsed = side.isCollapsed();

      if (!collapsed && Math.abs(side.getSize() - size) < SIZE_TOLERANCE) return;

      if (collapsed && animate && !prefersReducedMotion.current) {
        pendingOpen = { size, width: (paneGroupContentWidth(element) * size) / 100 };
        return;
      }

      expandTo({ side, element, size, animate });
    });
  });

  $effect(() => {
    const target = pendingOpen;
    const side = sidePane;
    const element = sideElement;

    if (target === null || host === null || side === null || element === null) return;

    const frame = { id: 0 };

    frame.id = requestAnimationFrame(() => {
      frame.id = requestAnimationFrame(() => {
        if (pendingOpen !== target) return;

        pendingOpen = null;
        expandTo({ side, element, size: target.size, animate: true });
      });
    });

    return () => cancelAnimationFrame(frame.id);
  });

  $effect(() => {
    const then = dismissing;

    if (then === null || motion.direction !== undefined) return;

    dismissing = null;
    untrack(then);
  });

  $effect(() => {
    if (content !== undefined) shown = content;
    else if (motion.direction === undefined && !isPhone.current) shown = undefined;
  });
</script>

<svelte:window onkeydown={closeOnEscape} />

<div class="relative h-full min-h-0 w-full">
  <PaneMotionGroup {motion} onLayoutChange={rememberLayout}>
    <Resizable.Pane order={1} defaultSize={100 - initialSize} minSize={40} class="relative min-w-0">
      {@render children()}
    </Resizable.Pane>

    {#if !isPhone.current}
      <Resizable.Handle
        class={cn(
          "bg-border/70 transition-colors hover:bg-border data-[active]:bg-border",
          !open && "pointer-events-none bg-transparent",
        )}
        onDraggingChange={(dragging) => (resizingByHand = dragging)}
        onkeydown={() => (resizingByHand = true)}
        onkeyup={() => (resizingByHand = false)}
        onblur={() => (resizingByHand = false)}
      />
      <Resizable.Pane
        bind:this={sidePane}
        bind:ref={sideElement}
        order={2}
        collapsible
        collapsedSize={0}
        defaultSize={initialSize}
        minSize={PANEL_MIN_PERCENT}
        maxSize={PANEL_MAX_PERCENT}
        onCollapse={closeFromHandle}
        class="relative min-w-0 overflow-hidden"
      >
        {#if shown !== undefined}
          <div
            bind:this={host}
            class="absolute inset-y-0 left-0 flex"
            style:width={hostWidth}
            data-circle-pane-host={shown.kind}
            data-pane-motion-host=""
          >
            {@render pane("side", shown, dismiss)}
          </div>
        {/if}
      </Resizable.Pane>
    {/if}
  </PaneMotionGroup>
</div>

{#if isPhone.current}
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
      data-circle-pane-drawer=""
    >
      {#if shown !== undefined}
        {@render pane("drawer", shown, dismiss)}
      {/if}
    </Drawer.Content>
  </Drawer.Root>
{/if}
