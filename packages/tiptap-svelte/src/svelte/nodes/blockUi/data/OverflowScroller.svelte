<script module lang="ts">
  const FADE_CLASS =
    "pointer-events-none absolute inset-y-0 z-30 w-6 from-[var(--thread-surface,hsl(var(--background)))] to-transparent opacity-0";

  const FADE_MOTION_CLASS =
    "transition-opacity duration-200 ease-out motion-reduce:transition-none";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { OverflowEdges } from "./overflowEdges.ts";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import { observeSize } from "#svelte/nodes/blockUi/primitives/sizeObserver.ts";
  import { BLOCK_UI_INSET_FOCUS_RING_CLASS } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import { NO_OVERFLOW, overflowEdges } from "./overflowEdges.ts";

  interface Props {
    labelledBy?: string;
    class?: string;
    children: Snippet;
  }

  const { labelledBy, class: className, children }: Props = $props();

  const live = useBlockUiLive();

  let edges = $state<OverflowEdges>(NO_OVERFLOW);
  let scrolled = $state(false);

  const track: Attachment<HTMLElement> = (element) => {
    const measure = (fromScroll: boolean) => {
      scrolled = fromScroll;
      edges = overflowEdges(element);
    };
    const onScroll = () => measure(true);

    untrack(() => measure(false));
    if (!live.current) return;

    const stops = Array.map([element, ...Array.fromIterable(element.children)], (target) =>
      observeSize(target, () => measure(false)),
    );

    element.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      Array.forEach(stops, (stop) => stop());
      element.removeEventListener("scroll", onScroll);
    };
  };
</script>

<div class="relative w-full min-w-0" data-overflow-scroller>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to scroll content that overflows.) -->
  <section
    class={cn(
      "w-full min-w-0 overflow-auto overscroll-x-contain",
      edges.overflowing && ["rounded-md", BLOCK_UI_INSET_FOCUS_RING_CLASS],
      className,
    )}
    aria-labelledby={edges.overflowing ? labelledBy : undefined}
    tabindex={edges.overflowing ? 0 : undefined}
    data-scroller
    {@attach track}
  >
    {@render children()}
  </section>
  <span
    class={cn(
      FADE_CLASS,
      "start-0 bg-gradient-to-r rtl:bg-gradient-to-l",
      scrolled && FADE_MOTION_CLASS,
      edges.start && "opacity-100",
    )}
    aria-hidden="true"
    data-edge-fade="start"
  ></span>
  <span
    class={cn(
      FADE_CLASS,
      "end-0 bg-gradient-to-l rtl:bg-gradient-to-r",
      scrolled && FADE_MOTION_CLASS,
      edges.end && "opacity-100",
    )}
    aria-hidden="true"
    data-edge-fade="end"
  ></span>
</div>
