<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { RecapPanelMode } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import { on } from "svelte/events";
  import { enterBackdrop, enterPanel, exitPanel, pinPanel } from "./recapPanelMotion";

  const TABBABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  interface Props {
    id: string;
    mode: RecapPanelMode;
    animate: boolean;
    dockTop: string;
    dockHeight: string;
    dockClass?: string;
    element?: HTMLElement;
    onClose: () => void;
    children: Snippet;
  }

  let {
    id,
    mode,
    animate,
    dockTop,
    dockHeight,
    dockClass,
    element = $bindable(),
    onClose,
    children,
  }: Props = $props();

  let backdrop = $state<HTMLDivElement>();

  const sheet = $derived(mode === "sheet");

  const enter: Attachment<HTMLElement> = (node) => {
    untrack(() => {
      if (animate) enterPanel(node, mode);
    });
  };

  const fadeIn: Attachment<HTMLElement> = (node) => {
    untrack(() => {
      if (animate) enterBackdrop(node);
    });
  };

  const trapFocus = (event: KeyboardEvent) => {
    if (!sheet || event.key !== "Tab" || element === undefined) return;

    const stops = Array.fromIterable(element.querySelectorAll<HTMLElement>(TABBABLE));
    const edge = event.shiftKey ? Array.head(stops) : Array.last(stops);
    const wrap = event.shiftKey ? Array.last(stops) : Array.head(stops);

    if (Option.isNone(edge) || Option.isNone(wrap) || document.activeElement !== edge.value) return;

    event.preventDefault();
    wrap.value.focus();
  };

  const trap: Attachment<HTMLElement> = (node) => on(node, "keydown", trapFocus);

  export const focusTabs = () => {
    element?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  };

  export const exit = (motion: boolean) => {
    if (element === undefined) return Promise.resolve();
    if (!sheet) pinPanel(element);
    if (!motion) return Promise.resolve();

    return exitPanel({ panel: element, backdrop, mode });
  };
</script>

{#if sheet}
  <div
    bind:this={backdrop}
    aria-hidden="true"
    class="fixed inset-0 z-50 bg-black/40 dark:bg-black/80"
    onclick={onClose}
    {@attach fadeIn}
  ></div>
{/if}

<!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role becomes dialog in sheet mode -->
<section
  bind:this={element}
  {id}
  role={sheet ? "dialog" : "region"}
  aria-modal={sheet ? "true" : undefined}
  aria-label={m.calls_recap_transcript_and_chat_label()}
  style:--recap-dock-top={dockTop}
  style:--recap-dock-height={dockHeight}
  class={cn(
    "flex min-w-0 flex-col",
    sheet
      ? "fixed inset-y-0 right-0 z-50 w-full bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] shadow-lg sm:w-[26rem] sm:border-l sm:border-border/70"
      : [
          "sticky top-[var(--recap-dock-top)] h-[var(--recap-dock-height)] w-[24rem] shrink-0 self-start border-l border-border/70 pb-4 pl-6",
          dockClass,
        ],
  )}
  {@attach enter}
  {@attach trap}
>
  {@render children()}
</section>
