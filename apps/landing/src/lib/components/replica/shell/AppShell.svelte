<script module lang="ts">
  const CANVAS_WIDTH_PX = 1280;

  const CANVAS_HEIGHT_PX = 820;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ShellDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import { clamp01, EASE_OUT } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import Sidebar from "./Sidebar.svelte";
  import { lensOpacity, PANE_WIDTH_PX } from "./shell";
  import Topbar from "./Topbar.svelte";

  interface Props {
    shell: ShellDisplay;
    compact: boolean;
    children: Snippet;
    pane?: Snippet;
    board?: Snippet;
    overlay?: Snippet;
    topbar?: boolean;
  }

  const { shell, compact, children, pane, board, overlay, topbar = true }: Props = $props();

  const lens = $derived(lensOpacity(shell));
  const chatShown = $derived(board === undefined ? 1 : lens.chat);
  const boardShown = $derived(board === undefined ? 0 : lens.board);
  const paneOpen = $derived(EASE_OUT(clamp01(shell.paneProgress ?? 1)));
</script>

{#snippet layer(content: Snippet, opacity: number, anchor: "start" | "end", skipCovered: boolean)}
  <div
    class={compact
      ? [
          "relative flex min-w-0 flex-col",
          board && "min-h-0 overflow-hidden",
          board && anchor === "end" && "justify-end",
        ]
      : "absolute inset-0 flex flex-col"}
    style:opacity
    style:content-visibility={skipCovered && opacity === 0 ? "hidden" : undefined}
    style:grid-area={compact ? "1 / 1" : undefined}
  >
    {@render content()}
  </div>
{/snippet}

{#if compact}
  <div
    class="relative flex min-h-full w-full flex-col overflow-hidden bg-background"
    data-replica-shell="compact"
  >
    {#if topbar}
      <div class="relative z-40 min-h-14 shrink-0 overflow-hidden border-b bg-background">
        <div class="flex h-14 items-center px-3">
          <span class="inline-flex size-10 shrink-0 items-center justify-center rounded-full">
            <Icon id="panel-left" size={16} />
          </span>
          <div class="flex min-w-0 flex-1 items-center gap-1 pl-1">
            <Topbar {shell} placement="phone" />
          </div>
        </div>
      </div>
    {/if}

    <div
      class={[
        "relative grid grid-cols-[minmax(0,1fr)]",
        board ? "flex-[1_0_auto] grid-rows-[minmax(0,1fr)]" : "flex-1",
      ]}
      style:height={board ? "var(--scene-viewport-height)" : undefined}
      data-replica-main=""
      data-demo={TARGETS.main}
    >
      {@render layer(children, chatShown, "end", true)}
      {#if board}
        {@render layer(board, boardShown, "start", false)}
      {/if}
    </div>

    {#if pane}
      <div
        class="absolute inset-0 z-50 flex flex-col bg-background"
        style:transform="translateY({(1 - paneOpen) * 100}%)"
        style:visibility={paneOpen > 0 ? undefined : "hidden"}
        data-replica-pane="drawer"
      >
        {@render pane()}
      </div>
    {/if}

    {#if overlay}
      <div class="pointer-events-none absolute inset-0 z-50">{@render overlay()}</div>
    {/if}
  </div>
{:else}
  <div
    class="relative flex overflow-hidden bg-background"
    style:width="{CANVAS_WIDTH_PX}px"
    style:height="var(--replica-canvas-height, {CANVAS_HEIGHT_PX}px)"
    data-replica-shell="desktop"
  >
    <Sidebar {shell} />
    <span class="w-px shrink-0 bg-border" aria-hidden="true"></span>

    <div class="relative flex min-w-0 flex-1 flex-col bg-background">
      {#if topbar}
        <Topbar {shell} placement="page" />
      {/if}

      <div class="relative flex min-h-0 flex-1">
        <div class="relative min-w-0 flex-1" data-replica-main="" data-demo={TARGETS.main}>
          {@render layer(children, chatShown, "end", true)}
          {#if board}
            {@render layer(board, boardShown, "start", false)}
          {/if}
        </div>

        <span
          class={["w-px shrink-0", pane && paneOpen > 0 ? "bg-border/70" : "bg-transparent"]}
          aria-hidden="true"
        ></span>

        {#if pane}
          <div
            class={[
              "relative min-w-0 shrink-0",
              paneOpen < 1 ? "overflow-hidden" : "z-10 overflow-visible",
            ]}
            style:width="{PANE_WIDTH_PX * paneOpen}px"
            data-replica-pane="side"
          >
            <div class="absolute inset-y-0 left-0 flex" style:width="{PANE_WIDTH_PX}px">
              {@render pane()}
            </div>
          </div>
        {/if}
      </div>

      {#if overlay}
        <div class="pointer-events-none absolute inset-0 z-50">{@render overlay()}</div>
      {/if}
    </div>
  </div>
{/if}
