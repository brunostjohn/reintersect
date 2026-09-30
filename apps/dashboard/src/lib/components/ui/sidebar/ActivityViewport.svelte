<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { cn, Sidebar } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import { POST_FLOATING_SURFACE_CLASS } from "$lib/components/teams/postView/postFloatingSurface";
  import { getActivityTargets } from "./activityTargets";
  import { overflowFade } from "./overflowFade";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  let viewport = $state<HTMLElement | null>(null);
  let targets = $state<ReturnType<typeof getActivityTargets>>({
    above: undefined,
    below: undefined,
  });

  const observeActivity = (node: HTMLElement) => {
    const update = () => {
      targets = getActivityTargets(node);
    };
    const resize = new ResizeObserver(update);
    const mutations = new MutationObserver(update);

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
    node.addEventListener("scroll", update, { passive: true });
    update();

    return () => {
      resize.disconnect();
      mutations.disconnect();
      node.removeEventListener("scroll", update);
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
    {@attach observeActivity}
  >
    <div class="flex flex-col gap-2">
      {@render children()}
    </div>
  </Sidebar.Content>
  {#each ["above", "below"] as const as direction (direction)}
    {@const target = targets[direction]}
    {#if target}
      <div
        class="pointer-events-none absolute inset-x-0 z-10 flex justify-center"
        class:top-1={direction === "above"}
        class:bottom-1={direction === "below"}
      >
        <button
          type="button"
          class={cn(
            POST_FLOATING_SURFACE_CLASS,
            "pointer-events-auto flex min-h-8 items-center gap-2 bg-muted/80 px-3 text-xs font-medium text-sidebar-foreground transition-colors hover:bg-muted/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background max-md:min-h-11",
          )}
          aria-label={m.sidebar_activity_show_new({ direction })}
          onclick={() => reveal(direction)}
        >
          <span class="size-1.5 rounded-full bg-brand-600" aria-hidden="true"></span>
          {m.common_labels_new_activity()}
        </button>
      </div>
    {/if}
  {/each}
</div>

<style>
  @property --overflow-fade-top {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  @property --overflow-fade-bottom {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  :global(.overflow-fade) {
    mask-image:
      linear-gradient(to bottom, transparent, black var(--overflow-fade-top)),
      linear-gradient(to top, transparent, black var(--overflow-fade-bottom));
    mask-composite: intersect;
    -webkit-mask-composite: source-in;
    transition:
      --overflow-fade-top 240ms cubic-bezier(0.33, 1, 0.68, 1),
      --overflow-fade-bottom 240ms cubic-bezier(0.33, 1, 0.68, 1);
  }
</style>
