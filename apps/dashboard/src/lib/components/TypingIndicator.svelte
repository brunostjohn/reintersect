<script module lang="ts">
  export interface TypingIndicatorPerson {
    kind: "member";
    firstName: string;
    fullName: string;
    id: string;
    image: string | undefined;
    imageSrcset: string | undefined;
    lastName: string;
  }

  export interface TypingIndicatorAgent {
    kind: "agent";
    firstName: string;
    fullName: string;
    id: string;
    lastName: "";
  }

  export type TypingIndicatorMember = TypingIndicatorPerson | TypingIndicatorAgent;

  const IN_PLACE_FADE_MS = 120;
</script>

<script lang="ts">
  import { cn, FacehashAvatar, ReintersectMarkAvatar, syncShimmerPhase } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { flip } from "svelte/animate";
  import { cubicInOut, cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { scale } from "svelte/transition";
  import { fitTypingLabel, typingLabels } from "./typingIndicatorLabels";

  interface Props {
    members?: TypingIndicatorMember[];
    class?: string;
    containerClass?: string;
    inPlace?: boolean;
  }

  type AnimationItem =
    | {
        id: string;
        index: number;
        kind: "avatar";
        member: TypingIndicatorMember;
      }
    | {
        id: "typing-text";
        kind: "text";
      };

  const { members = [], class: className, containerClass, inPlace = false }: Props = $props();

  let fit = $state({ avatarCount: 3, labelIndex: 0 });
  const memberCount = $derived(members.length);
  const labels = $derived(typingLabels(members));
  const avatarsToShow = $derived(members.slice(0, fit.avatarCount));
  const animationItems = $derived<AnimationItem[]>([
    ...avatarsToShow.map((member, index) => ({
      id: member.id,
      index,
      kind: "avatar" as const,
      member,
    })),
    { id: "typing-text", kind: "text" },
  ]);

  const observeFit = (panel: HTMLElement) => {
    const count = memberCount;
    const parent = panel.parentElement;
    const text = panel.querySelector<HTMLElement>(".shimmer");
    const measurements = [...panel.querySelectorAll<HTMLElement>("[data-typing-measure]")];

    if (!(parent && text)) return;

    const update = () => {
      const avatar = panel.querySelector<HTMLElement>("[data-typing-avatar]");
      const avatarWidth = avatar?.offsetWidth ?? 0;
      const avatarStep = avatarWidth * 0.75;
      const labelWidths = measurements.map((element) => element.offsetWidth);
      const parentStyle = getComputedStyle(parent);
      const panelStyle = getComputedStyle(panel);
      const horizontalInsets = [
        parentStyle.paddingLeft,
        parentStyle.paddingRight,
        panelStyle.marginLeft,
        panelStyle.marginRight,
        panelStyle.paddingLeft,
        panelStyle.paddingRight,
        panelStyle.borderLeftWidth,
        panelStyle.borderRightWidth,
      ].reduce((width, value) => width + (Number.parseFloat(value) || 0), 0);
      const gap = Number.parseFloat(getComputedStyle(text).marginInlineStart) || 0;
      const availableWidth = parent.clientWidth - horizontalInsets;

      if (availableWidth <= 0) return;

      const nextFit = fitTypingLabel({
        availableWidth,
        avatarWidth,
        avatarStep,
        gap,
        memberCount: count,
        labelWidths,
      });

      untrack(() => {
        if (fit.avatarCount === nextFit.avatarCount && fit.labelIndex === nextFit.labelIndex)
          return;

        fit = nextFit;
      });
    };
    const observer = new ResizeObserver(update);

    observer.observe(panel);
    observer.observe(parent);
    for (const element of measurements) observer.observe(element);
    document.fonts?.addEventListener("loadingdone", update);
    update();

    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", update);
    };
  };

  const itemEnter = (kind: AnimationItem["kind"]) => ({
    duration: kind === "avatar" && !inPlace && !prefersReducedMotion.current ? 160 : 0,
    easing: cubicOut,
    opacity: kind === "avatar" ? 0 : 1,
    start: kind === "avatar" ? 0.92 : 1,
  });

  const itemExit = (kind: AnimationItem["kind"]) => ({
    duration: kind === "avatar" && !inPlace && !prefersReducedMotion.current ? 120 : 0,
    easing: cubicOut,
    opacity: kind === "avatar" ? 0 : 1,
    start: kind === "avatar" ? 0.92 : 1,
  });

  const layoutMove: typeof flip = (node, { from, to }) =>
    flip(
      node,
      { from: new DOMRect(from.x, from.y, to.width, to.height), to },
      {
        duration: inPlace || prefersReducedMotion.current ? 0 : 180,
        easing: cubicInOut,
      },
    );

  const panelReveal = (node: Element) => {
    if (inPlace) {
      return { duration: IN_PLACE_FADE_MS, easing: cubicOut, css: (t: number) => `opacity: ${t};` };
    }

    const { marginBottom, marginTop } = getComputedStyle(node);
    const { height } = node.getBoundingClientRect();
    const marginTopPixels = Number.parseFloat(marginTop);
    const marginBottomPixels = Number.parseFloat(marginBottom);

    // biome-ignore-start format: Preserve CSS template indentation; Biome churn is rejected by reviewdog.
    return {
      duration: prefersReducedMotion.current ? 0 : 180,
      easing: cubicOut,
      css: (t: number, u: number) => `
                                  height: ${t * height}px;
                                  margin-top: ${t * marginTopPixels}px;
                                  margin-bottom: ${t * marginBottomPixels}px;
                                  opacity: ${t};
                                  overflow: hidden;
                                  transform: translate3d(0, ${u * 6}px, 0);
                                `,
    };
    // biome-ignore-end format: Preserve CSS template indentation; Biome churn is rejected by reviewdog.
  };
</script>

{#if memberCount > 0}
  <div
    class={cn("typing-panel min-w-0 max-w-full", containerClass)}
    transition:panelReveal
    {@attach observeFit}
  >
    <span class="sr-only" aria-live="polite" aria-atomic="true">{labels.accessibleLabel}</span>
    <div
      data-typing-row
      class={cn("flex min-w-0 items-center text-xs text-muted-foreground", className)}
      aria-hidden="true"
    >
      <span class="typing-measurements" aria-hidden="true">
        {#each labels.visibleLabels as label, index (index)}
          <span data-typing-measure>{label}</span>
        {/each}
      </span>
      {#each animationItems as item (item.id)}
        <span
          class={cn(
            "typing-item",
            item.kind === "avatar" && "relative inline-flex shrink-0",
            item.kind === "avatar" && item.index > 0 && "-ml-1.5",
            item.kind === "text" && "shimmer ml-2 min-w-0 whitespace-nowrap",
          )}
          data-typing-avatar={item.kind === "avatar" ? "" : undefined}
          style:z-index={item.kind === "avatar" ? avatarsToShow.length - item.index : undefined}
          in:scale={itemEnter(item.kind)}
          out:scale={itemExit(item.kind)}
          animate:layoutMove
          {@attach item.kind === "text" ? syncShimmerPhase : undefined}
        >
          {#if item.kind === "avatar"}
            {#if item.member.kind === "agent"}
              <ReintersectMarkAvatar class="size-6 ring-1 ring-black/10 dark:ring-white/15" />
            {:else}
              <FacehashAvatar
                id={item.member.id}
                name={item.member.fullName}
                imageUrl={item.member.image}
                srcset={item.member.imageSrcset}
                sizes="24px"
                class="size-6 overflow-hidden bg-transparent"
                placeholderClass="text-[0.6rem]"
              />
            {/if}
          {:else}
            {labels.visibleLabels[fit.labelIndex] ?? labels.visibleLabels.at(-1)}
          {/if}
        </span>
      {/each}
    </div>
  </div>
{/if}

<style>
  .typing-panel {
    will-change: transform, opacity;
  }

  .typing-item {
    will-change: transform, opacity;
  }

  .typing-measurements {
    position: absolute;
    width: 0;
    height: 0;
    overflow: hidden;
    visibility: hidden;
    pointer-events: none;
  }

  .typing-measurements span {
    display: block;
    width: max-content;
    white-space: nowrap;
  }
</style>
