<script lang="ts">
  import type { ReactionActor } from "$lib/components/reactions/reactionActors";
  import { m } from "@reintersect/copy/messages";
  import { decodeReactionKey } from "@reintersect/effect/schema";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { cn, mergeProps, Tooltip, useIsPhone } from "@reintersect/ui";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { Match } from "effect";
  import { useDebounce } from "runed";
  import { getContext, onDestroy } from "svelte";
  import { cubicOut } from "svelte/easing";
  import { fly } from "svelte/transition";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import ReactionActorList from "$lib/components/reactions/ReactionActorList.svelte";
  import {
    getReactionLabel,
    REACTION_DETAILS_CONTEXT,
    type ReactionDetailsContext,
  } from "$lib/components/reactions/reactionDetails";
  import { useReactionColour } from "$lib/hooks";
  import { createNonPropagatingHandler } from "$lib/utils";

  const CHIP_REMOVAL_DURATION_MS = 160;
  const FADE_EXIT_PROGRESS_RATIO = 0.7;
  const COLLAPSE_EXIT_PROGRESS_START = 0.6;
  const COLLAPSE_EXIT_PROGRESS_RATIO = 0.4;
  const EXIT_SCALE_DELTA = 0.08;
  const LONG_PRESS_DURATION_MS = 350;
  const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

  interface Props {
    actors: ReactionActor[];
    emoji: string;
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
    tooltipTestId?: string;
    live?: boolean;
    compact?: boolean;
  }

  interface ChipButtonProps {
    props: ChipProps;
  }

  type ChipProps = Record<string, unknown>;

  const {
    actors,
    onReact,
    onUnreact,
    emoji,
    tooltipTestId,
    live = true,
    compact = false,
  }: Props = $props();

  const auth = useAuthContext();
  const isPhone = useIsPhone();
  const customEmojiAdapter = useOptionalCustomEmojiAdapter();
  const reactionDetails = getContext<ReactionDetailsContext | undefined>(REACTION_DETAILS_CONTEXT);
  const colourStore = useReactionColour(() => ({ key: emoji }));

  const reactionKey = $derived(decodeReactionKey(emoji));
  const isCustom = $derived(reactionKey._tag === "custom");
  const customRecord = $derived(
    Match.value(reactionKey).pipe(
      Match.tag("unicode", () => undefined),
      Match.tag("custom", ({ customEmojiId }) => customEmojiAdapter?.byId(customEmojiId)),
      Match.exhaustive,
    ),
  );
  const label = $derived(getReactionLabel(emoji, customEmojiAdapter));
  const accessibleLabel = $derived(isCustom ? label : emoji);
  const isLizard = $derived(emoji === "🦎");
  const count = $derived(actors.length);
  const isReacted = $derived(actors.some((actor) => actor.userId === auth.userId));
  const canToggle = $derived(isReacted ? onUnreact !== undefined : onReact !== undefined);
  const showTooltip = $derived(live && !isPhone.current);
  const showDrawer = $derived(live && isPhone.current && reactionDetails !== undefined);
  const reactionCountText = $derived(m.composer_reaction_count({ count }));
  const reactionAriaLabel = $derived.by(() => {
    if (!canToggle)
      return m.composer_reaction_label({ label: accessibleLabel, countText: reactionCountText });

    return isReacted
      ? m.composer_reaction_remove_label({ label: accessibleLabel, countText: reactionCountText })
      : m.composer_reaction_add_label({ label: accessibleLabel, countText: reactionCountText });
  });

  let userClicked = $state(false);
  let suppressClick = $state(false);
  let pressTimer = $state<number>();
  let pressOrigin = $state<{ x: number; y: number }>();
  const debouncedClicked = useDebounce(() => {
    userClicked = false;
  }, 50);

  const handleClick = () => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (!canToggle) return;

    userClicked = true;
    if (isReacted) {
      onUnreact?.(emoji);
    } else {
      onReact?.(emoji);
    }
    debouncedClicked();
  };

  const clearPress = () => {
    if (pressTimer !== undefined) window.clearTimeout(pressTimer);
    pressTimer = undefined;
    pressOrigin = undefined;
  };

  const openDrawer = () => {
    clearPress();
    suppressClick = true;
    reactionDetails?.open(emoji);
  };

  const startPress = (x: number, y: number) => {
    clearPress();
    pressOrigin = { x, y };
    pressTimer = window.setTimeout(openDrawer, LONG_PRESS_DURATION_MS);
  };

  const movePress = (x: number, y: number) => {
    if (
      pressOrigin &&
      Math.hypot(x - pressOrigin.x, y - pressOrigin.y) > LONG_PRESS_MOVE_TOLERANCE_PX
    ) {
      clearPress();
    }
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (event.isPrimary) suppressClick = false;
    if (!showDrawer || event.pointerType !== "touch" || !event.isPrimary) return;

    startPress(event.clientX, event.clientY);
  };

  const handleTouchStart = (event: TouchEvent) => {
    if (!showDrawer || event.touches.length !== 1) return;

    suppressClick = false;
    startPress(event.touches[0].clientX, event.touches[0].clientY);
  };

  const handleTouchMove = (event: TouchEvent) => {
    if (event.touches.length !== 1) return;

    movePress(event.touches[0].clientX, event.touches[0].clientY);
  };

  const handleContextMenu = (event: MouseEvent) => {
    if (!showDrawer) return;

    event.preventDefault();
    event.stopPropagation();
    openDrawer();
  };

  onDestroy(clearPress);

  const prefersReducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const chipRemoval = ({ offsetWidth }: HTMLElement) => ({
    duration: prefersReducedMotion() ? 0 : CHIP_REMOVAL_DURATION_MS,
    easing: cubicOut,
    css: (t: number) => {
      const exitProgress = 1 - t;
      const fadeProgress = Math.min(exitProgress / FADE_EXIT_PROGRESS_RATIO, 1);
      const collapseProgress = Math.max(
        0,
        (exitProgress - COLLAPSE_EXIT_PROGRESS_START) / COLLAPSE_EXIT_PROGRESS_RATIO,
      );
      const opacity = 1 - fadeProgress;
      const scale = 1 - fadeProgress * EXIT_SCALE_DELTA;
      const widthScale = 1 - collapseProgress;

      return `width: ${offsetWidth * widthScale}px; opacity: ${opacity}; transform: scale(${scale}); transform-origin: center;`;
    },
  });
</script>

{#snippet chipContent()}
  <span class="reaction-glass" aria-hidden="true">
    <span class="reaction-tint" style={colourStore.backgroundStyle}></span>
  </span>
  <span
    class={cn(
      "relative flex items-center gap-1.5",
      compact ? "px-2 py-[3px]" : "px-2.5 py-1.5",
    )}
  >
    {#if customRecord}
      <span class="flex size-4 items-center justify-center">
        <CustomEmojiImage
          src={customRecord.src}
          srcset={customRecord.srcset}
          sizes="16px"
          name={customRecord.name}
          style="--emoji-size: 16px"
          muted={customRecord.deletedAt !== null}
        />
      </span>
    {:else if isCustom}
      <span class="font-mono text-xs text-muted-foreground">:?:</span>
    {:else}
      <span class="text-sm leading-none">
        {emoji}
      </span>
    {/if}
    <span class="relative">
      <span
        class="block min-w-[1ch] text-center text-xs font-medium leading-none text-transparent tabular-nums"
        aria-hidden="true"
      >
        {count}
      </span>
      {#key count}
        <span
          class="absolute inset-0 min-w-[1ch] text-center text-xs font-medium leading-none text-foreground tabular-nums"
          transition:fly={{ y: userClicked ? 0 : 10, duration: userClicked ? 0 : 100 }}
        >
          {count + (isLizard ? 1 : 0)}
        </span>
      {/key}
    </span>
  </span>
{/snippet}

{#snippet chipButton(props: ChipProps)}
  <button
    {...mergeProps(props, {
      onclick: createNonPropagatingHandler(handleClick),
      onpointerdown: handlePointerDown,
      onpointermove: (event: PointerEvent) => movePress(event.clientX, event.clientY),
      onpointerup: clearPress,
      onpointercancel: clearPress,
      ontouchstart: handleTouchStart,
      ontouchmove: handleTouchMove,
      ontouchend: clearPress,
      ontouchcancel: clearPress,
      oncontextmenu: handleContextMenu,
      onkeydown: () => (suppressClick = false),
    })}
    type="button"
    aria-pressed={isReacted}
    aria-disabled={canToggle ? undefined : true}
    aria-label={reactionAriaLabel}
    style:--emoji-edge={colourStore.edgeColour}
    class={cn(
      "reaction-chip relative m-[3px] flex select-none items-center justify-center rounded-full",
      compact ? "min-h-6" : "min-h-7",
    )}
  >
    {@render chipContent()}
  </button>
{/snippet}

<span class="inline-block overflow-hidden" out:chipRemoval>
  {#if showTooltip}
    <Tooltip.Root delayDuration={700}>
      <Tooltip.Trigger>
        {#snippet child(childProps: ChipButtonProps)}
          {@render chipButton(childProps.props)}
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content collisionPadding={8}>
          <ReactionActorList {actors} {emoji} {label} {tooltipTestId} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  {:else}
    {@render chipButton({})}
  {/if}
</span>

<style>
  .reaction-chip {
    --glass-edge: hsl(var(--foreground) / 0.09);
    --glass-ring-width: 0px;
    --glass-shadow: hsl(var(--foreground) / 0.05);
    --glass-tint-opacity: 0.2;
    -webkit-tap-highlight-color: transparent;
    -webkit-touch-callout: none;
  }

  :global(.dark) .reaction-chip {
    --glass-edge: hsl(0 0% 100% / 0.06);
    --glass-shadow: hsl(0 0% 0% / 0.28);
    --glass-tint-opacity: 0.175;
  }

  .reaction-glass {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    border-radius: inherit;
    background: linear-gradient(to bottom, hsl(var(--background) / 0.6), hsl(var(--muted) / 0.16));
    box-shadow:
      0 0 0 var(--glass-ring-width) var(--glass-edge),
      0 1px 2px var(--glass-shadow);
    backdrop-filter: blur(8px) saturate(1.2);
    transition: box-shadow 150ms ease-out;
  }

  :global(html[data-keyboard="open"]) .reaction-glass {
    backdrop-filter: none;
  }

  :global(.dark) .reaction-glass {
    background: linear-gradient(
      to bottom,
      hsl(var(--foreground) / 0.09),
      hsl(var(--foreground) / 0.035)
    );
  }

  .reaction-tint {
    position: absolute;
    inset: 0;
    opacity: var(--glass-tint-opacity);
    transition: opacity 150ms ease-out;
  }

  .reaction-chip[aria-pressed="true"] {
    --glass-tint-opacity: 0.4;
    --glass-edge: color-mix(
      in srgb,
      var(--emoji-edge, hsl(var(--foreground) / 0.5)) 75%,
      hsl(var(--background))
    );
    --glass-ring-width: 1.5px;
  }

  :global(.dark) .reaction-chip[aria-pressed="true"] {
    --glass-tint-opacity: 0.3;
    --glass-edge: color-mix(
      in srgb,
      var(--emoji-edge, hsl(var(--foreground) / 0.5)) 70%,
      hsl(var(--foreground) / 0.5)
    );
  }

  .reaction-chip:focus-visible {
    outline: 2px solid hsl(var(--ring));
    outline-offset: 0;
  }

  .reaction-chip[aria-disabled="true"] {
    cursor: default;
  }

  @media (hover: hover) and (pointer: fine) {
    .reaction-chip:not([aria-disabled="true"]):hover {
      --glass-tint-opacity: 0.3;
    }

    .reaction-chip[aria-pressed="true"]:not([aria-disabled="true"]):hover {
      --glass-tint-opacity: 0.5;
    }

    :global(.dark) .reaction-chip:not([aria-disabled="true"]):hover {
      --glass-tint-opacity: 0.25;
    }

    :global(.dark) .reaction-chip[aria-pressed="true"]:not([aria-disabled="true"]):hover {
      --glass-tint-opacity: 0.375;
    }
  }

  .reaction-chip:not([aria-disabled="true"]):active .reaction-glass {
    box-shadow: 0 0 0 var(--glass-ring-width) var(--glass-edge);
  }

  @media (pointer: coarse) {
    .reaction-chip {
      min-height: 44px;
      min-width: 44px;
      margin-block: 0;
    }

    .reaction-glass {
      inset-block: 8px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .reaction-glass,
    .reaction-tint {
      transition: none;
    }
  }
</style>
