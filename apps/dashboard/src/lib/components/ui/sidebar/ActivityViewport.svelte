<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { cn, overflowFade, Sidebar } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import { POST_FLOATING_SURFACE_CLASS } from "$lib/components/teams/postView/postFloatingSurface";
  import {
    type ActivityDirection,
    getActivityTargets,
    pickActivityLead,
    readActivity,
  } from "./activityTargets";
  import { useSidebarSwap } from "./sidebarSwapContext.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const sidebarSwap = useSidebarSwap();

  const FLY_DISTANCE_PX = 48;
  const SCROLL_IDLE_MS = 150;
  const LEAD_SWAP_MS = 240;

  let viewport = $state<HTMLElement | null>(null);
  let arrival = $state({ above: 0, below: 0 });
  let lead = $state<ActivityDirection | null>(null);
  let scrollLinked = $state(false);

  const flyProgress = (distancePastEdge: number) =>
    Math.min(1, Math.max(0, distancePastEdge / FLY_DISTANCE_PX));

  const observeActivity = (node: HTMLElement) => {
    const scroll: { lastAt: number; idle: ReturnType<typeof setTimeout> | undefined } = {
      lastAt: Number.NEGATIVE_INFINITY,
      idle: undefined,
    };
    const swap = { at: Number.NEGATIVE_INFINITY };
    const pending = { frame: 0 };
    const update = () => {
      cancelAnimationFrame(pending.frame);
      pending.frame = 0;

      const { bounds, reach, targets: nextTargets } = readActivity(node);
      const progress = { above: flyProgress(reach.above), below: flyProgress(reach.below) };
      const nextLead = pickActivityLead({
        current: lead,
        above:
          nextTargets.above && progress.above > 0
            ? { unread: nextTargets.above.unread, distance: bounds.top - nextTargets.above.center }
            : undefined,
        below:
          nextTargets.below && progress.below > 0
            ? {
                unread: nextTargets.below.unread,
                distance: nextTargets.below.center - bounds.bottom,
              }
            : undefined,
      });
      const now = performance.now();
      const scrolling = now - scroll.lastAt < SCROLL_IDLE_MS;

      if (nextLead !== lead) swap.at = now;

      arrival = scrolling ? progress : { above: 1, below: 1 };
      lead = nextLead;
      scrollLinked = scrolling && now - swap.at >= LEAD_SWAP_MS;
    };
    const settle = () => update();
    const settleNextFrame = () => {
      if (pending.frame === 0) pending.frame = requestAnimationFrame(settle);
    };
    const rest = () => {
      scroll.lastAt = Number.NEGATIVE_INFINITY;
      update();
    };
    const follow = () => {
      const now = performance.now();

      if (lead !== null && now - scroll.lastAt >= SCROLL_IDLE_MS) swap.at = now;

      scroll.lastAt = now;
      clearTimeout(scroll.idle);
      scroll.idle = setTimeout(rest, SCROLL_IDLE_MS);
      update();
    };
    const resize = new ResizeObserver(settle);
    const mutations = new MutationObserver(settleNextFrame);

    resize.observe(node);
    if (node.firstElementChild) resize.observe(node.firstElementChild);
    mutations.observe(node, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "data-sidebar-activity",
        "data-sidebar-unread",
        "data-sidebar-ambient",
        "data-state",
        "hidden",
      ],
    });
    node.addEventListener("scroll", follow, { passive: true });
    settleNextFrame();

    return () => {
      cancelAnimationFrame(pending.frame);
      clearTimeout(scroll.idle);
      resize.disconnect();
      mutations.disconnect();
      node.removeEventListener("scroll", follow);
    };
  };

  const reveal = (direction: "above" | "below") => {
    if (!viewport) return;

    const target = getActivityTargets(viewport)[direction];
    if (!target) return;

    const bounds = viewport.getBoundingClientRect();
    viewport.scrollTo({
      top: viewport.scrollTop + target.center - (bounds.top + bounds.bottom) / 2,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
    target.node.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true });
    analytics.capture("sidebar_activity_navigation_requested", {
      direction,
      strength: target.unread ? "unread" : "ambient",
    });
  };
</script>

<div class="relative flex min-h-0 flex-1 flex-col">
  <Sidebar.Content
    bind:ref={viewport}
    class="overflow-fade"
    {@attach overflowFade}
    {@attach sidebarSwap?.appHidden ? undefined : observeActivity}
  >
    <div class="flex flex-col gap-2">
      {@render children()}
    </div>
  </Sidebar.Content>
  {#each ["above", "below"] as const as direction (direction)}
    {@const shown = lead === direction}
    <div
      class={cn(
        "pointer-events-none absolute inset-x-0 z-10 flex h-16 justify-center overflow-clip",
        direction === "above" ? "top-0 items-start pt-3" : "bottom-0 items-end pb-3",
      )}
      aria-hidden={shown ? undefined : "true"}
      inert={!shown}
    >
      <button
        type="button"
        class={cn(
          POST_FLOATING_SURFACE_CLASS,
          "activity-pill flex min-h-8 items-center gap-2 bg-muted/80 px-3 text-xs font-medium text-sidebar-foreground hover:border-muted-foreground/50 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background max-md:min-h-11",
          shown && "pointer-events-auto",
        )}
        data-activity-pill={direction}
        data-scroll-linked={scrollLinked ? "" : undefined}
        style:--pill-arrival={shown ? arrival[direction] : 0}
        aria-label={m.sidebar_activity_show_new({ direction })}
        onclick={() => reveal(direction)}
      >
        <span class="size-1.5 rounded-full bg-brand-600" aria-hidden="true"></span>
        {m.common_labels_new_activity()}
      </button>
    </div>
  {/each}
</div>

<style>
  .activity-pill {
    --pill-travel: -56px;
    --pill-feather: 12px;
    --pill-ease: cubic-bezier(0.23, 1, 0.32, 1);
    --pill-shift: calc((1 - var(--pill-arrival)) * var(--pill-travel));
    transform: translateY(var(--pill-shift));
    opacity: min(1, calc(var(--pill-arrival) * 1.5));
    mask-image: linear-gradient(
      to bottom,
      transparent calc(-1 * var(--pill-feather) - var(--pill-shift)),
      black calc(-1 * var(--pill-shift))
    );
    transition:
      --pill-arrival 240ms var(--pill-ease),
      background-color 150ms ease-out,
      border-color 150ms ease-out;
  }

  .activity-pill[data-activity-pill="below"] {
    --pill-travel: 56px;
    mask-image: linear-gradient(
      to top,
      transparent calc(var(--pill-shift) - var(--pill-feather)),
      black var(--pill-shift)
    );
  }

  .activity-pill[data-scroll-linked] {
    transition:
      background-color 150ms ease-out,
      border-color 150ms ease-out;
  }

  @media (prefers-reduced-motion: reduce) {
    .activity-pill,
    .activity-pill[data-activity-pill="below"] {
      transform: none;
      mask-image: none;
    }
  }
</style>
