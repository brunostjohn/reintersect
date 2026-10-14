<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn, Resizable } from "@reintersect/ui";
  import { untrack } from "svelte";
  import {
    PANEL_MOTION_MS,
    panelConstraints,
    panelContentWidth,
    panelOpenSize,
    stageWidthSlack,
  } from "$lib/components/calls/panel/panelSizing";
  import { useCallPanelWidth } from "./callPanelWidth.svelte";

  interface Props {
    open?: boolean;
    stage: Snippet<[number]>;
    panel: Snippet<[() => void]>;
  }

  let { open = $bindable(false), stage, panel }: Props = $props();

  const PANE_MOTION =
    "transition-[flex-grow] [transition-duration:220ms] ease-in-out motion-reduce:transition-none group-has-[[data-pane-resizer][data-active=pointer]]/split:transition-none";

  const width = useCallPanelWidth();

  let pane = $state<ReturnType<typeof Resizable.Pane>>();
  let groupWidth = $state(0);
  let stageWidth = $state(0);
  let lastOpenSize = $state(width.size);

  const constraints = $derived(panelConstraints(groupWidth));
  const openSize = $derived(panelOpenSize(lastOpenSize, constraints));
  const panelSize = $derived(open ? openSize : 0);
  const contentWidth = $derived(panelContentWidth(groupWidth, openSize));
  const slack = $derived(stageWidthSlack({ groupWidth, panelSize, stageWidth }));

  const restingPanelSize = $derived.by(() => {
    const current = constraints;

    return untrack(() => (open ? panelOpenSize(lastOpenSize, current) : 0));
  });

  const close = () => {
    open = false;
  };

  const rememberSize = (size: number) => {
    if (size <= 0 || size === openSize) return;

    lastOpenSize = size;
    width.setSize(size);
  };

  const holdForExit = (_node: Element) => ({
    duration: globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ? 0
      : PANEL_MOTION_MS,
  });

  $effect(() => {
    if (open) pane?.resize(openSize);
    else pane?.collapse();
  });
</script>

<div class="size-full" bind:clientWidth={groupWidth}>
  <Resizable.PaneGroup direction="horizontal" class="group/split">
    <Resizable.Pane
      id="call-stage"
      order={1}
      defaultSize={100 - restingPanelSize}
      minSize={constraints.stageMin}
      class={PANE_MOTION}
    >
      <div class="size-full" bind:clientWidth={stageWidth}>
        {@render stage(slack)}
      </div>
    </Resizable.Pane>

    <Resizable.Handle
      disabled={!open}
      tabindex={open ? 0 : -1}
      class={cn(
        "bg-border/70 transition-opacity [transition-duration:220ms] ease-in-out motion-reduce:transition-none",
        !open && "opacity-0",
      )}
    />

    <Resizable.Pane
      bind:this={pane}
      id="call-panel"
      order={2}
      defaultSize={restingPanelSize}
      minSize={constraints.panelMin}
      maxSize={constraints.panelMax}
      collapsible
      collapsedSize={0}
      onResize={rememberSize}
      onCollapse={close}
      onExpand={() => (open = true)}
      class={cn("bg-background", PANE_MOTION)}
    >
      {#if open}
        <div class="h-full" style:width="{contentWidth}px" out:holdForExit>
          {@render panel(close)}
        </div>
      {/if}
    </Resizable.Pane>
  </Resizable.PaneGroup>
</div>
