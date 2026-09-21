<script lang="ts">
  import type { ReactionActor } from "$lib/components/reactions/reactionActors";
  import { profileName } from "@reintersect/effect/clientUtils";
  import { cn, mergeProps, Tooltip, useIsPhone } from "@reintersect/ui";
  import { useDebounce } from "runed";
  import { cubicOut } from "svelte/easing";
  import { fly } from "svelte/transition";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useEmojiColour } from "$lib/hooks";
  import { createNonPropagatingHandler, testIdProps } from "$lib/utils";

  const CHIP_REMOVAL_DURATION_MS = 160;
  const FADE_EXIT_PROGRESS_RATIO = 0.7;
  const COLLAPSE_EXIT_PROGRESS_START = 0.6;
  const COLLAPSE_EXIT_PROGRESS_RATIO = 0.4;
  const EXIT_SCALE_DELTA = 0.08;

  interface Props {
    actors: ReactionActor[];
    emoji: string;
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
    hideTooltipOnPhone?: boolean;
    tooltipTestId?: string;
    live?: boolean;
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
    hideTooltipOnPhone = false,
    tooltipTestId,
    live = true,
  }: Props = $props();

  const auth = useAuthContext();
  const isPhone = useIsPhone();
  const isLizard = $derived(emoji === "🦎");
  const count = $derived(actors.length);
  const isReacted = $derived(actors.some((actor) => actor.userId === auth.userId));
  const canToggle = $derived(isReacted ? onUnreact !== undefined : onReact !== undefined);
  const showTooltip = $derived(live && !(hideTooltipOnPhone && isPhone.current));
  const reactionCountText = $derived(
    `${count} ${count === 1 ? "person has" : "people have"} reacted.`,
  );
  const reactionAriaLabel = $derived.by(() => {
    if (!canToggle) return `${emoji} reaction. ${reactionCountText}`;

    return `${isReacted ? "Remove" : "Add"} ${emoji} reaction. ${reactionCountText}`;
  });

  let userClicked = $state(false);
  const debouncedClicked = useDebounce(() => {
    userClicked = false;
  }, 50);

  const handleClick = () => {
    if (!canToggle) return;

    userClicked = true;
    if (isReacted) {
      onUnreact?.(emoji);
    } else {
      onReact?.(emoji);
    }
    debouncedClicked();
  };

  const colourStore = useEmojiColour(() => ({ emoji }));
  const outerClass =
    "group/chip relative m-0.5 flex select-none items-center justify-center rounded-md p-0.5";
  const innerClass =
    "relative flex h-full w-full items-center gap-2 rounded-[calc(0.375rem-2px)] px-2 py-1";
  const overlayClass = $derived(
    cn(
      "pointer-events-none absolute inset-0 rounded-[calc(0.375rem-2px)] bg-muted transition-all",
      isReacted
        ? "bg-opacity-80 md:group-hover/chip:bg-opacity-50"
        : "bg-opacity-100 md:group-hover/chip:bg-opacity-75",
    ),
  );

  const tooltipProps = $derived(tooltipTestId ? testIdProps(tooltipTestId) : {});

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
  <div class={innerClass} style={colourStore.backgroundStyle}>
    <div class={overlayClass} aria-hidden="true"></div>
    <p class="relative text-sm leading-none">
      {emoji}
    </p>
    <div class="relative">
      <p
        class="relative min-w-[1ch] text-center text-xs leading-none text-transparent tabular-nums"
      >
        {count}
      </p>
      {#key count}
        <p
          class="absolute inset-0 min-w-[1ch] text-center text-xs leading-none text-muted-foreground tabular-nums"
          style={colourStore.textStyle}
          transition:fly={{ y: userClicked ? 0 : 10, duration: userClicked ? 0 : 100 }}
        >
          {count + (isLizard ? 1 : 0)}
        </p>
      {/key}
    </div>
  </div>
{/snippet}

{#snippet chipButton(props: ChipProps)}
  <button
    {...mergeProps(props, { onclick: createNonPropagatingHandler(handleClick) })}
    type="button"
    aria-pressed={isReacted}
    aria-disabled={canToggle ? undefined : true}
    aria-label={reactionAriaLabel}
    class:bg-muted-foreground={colourStore.isLoading}
    class:bg-opacity-20={colourStore.isLoading && !isReacted}
    class:bg-opacity-50={colourStore.isLoading && isReacted}
    style={isReacted ? colourStore.borderStyleReacted : colourStore.borderStyleUnreacted}
    class={outerClass}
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
      <Tooltip.Content>
        <div class="flex flex-col gap-1" {...tooltipProps}>
          {#if isLizard}
            <div class="flex items-center gap-2.5">
              🦎
              <p class="text-sm">Lizard</p>
            </div>
          {/if}
          {#each actors as actor (actor.userId ?? actor.memberId ?? actor.id)}
            <div class="flex items-center gap-2">
              <AvatarWrapper memberId={actor.memberId} user={actor.user ?? null} class="size-4" />
              <p class="text-sm">
                {profileName(actor)}
              </p>
            </div>
          {/each}
        </div>
      </Tooltip.Content>
    </Tooltip.Root>
  {:else}
    {@render chipButton({})}
  {/if}
</span>
