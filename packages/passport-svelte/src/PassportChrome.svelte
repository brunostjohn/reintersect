<script lang="ts">
  import type { Component, Snippet } from "svelte";
  import type { StoryMode } from "./types";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import Pause from "@lucide/svelte/icons/pause";
  import Play from "@lucide/svelte/icons/play";
  import Share from "@lucide/svelte/icons/share";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Tooltip } from "@reintersect/ui";
  import { EASE_OUT } from "#render/map/curves.ts";

  interface Props {
    mode: StoryMode | "status";
    paused?: boolean;
    reducedMotion?: boolean;
    progress?: Snippet;
    closeLabel?: string;
    onClose: () => void;
    onSkip?: () => void;
    onTogglePause?: () => void;
    onBack?: () => void;
    onShare?: () => void;
  }

  const {
    mode,
    paused = false,
    reducedMotion = false,
    progress,
    closeLabel = m.passport_close(),
    onClose,
    onSkip,
    onTogglePause,
    onBack,
    onShare,
  }: Props = $props();

  const DROP_MS = 200;
  const DROP_PX = 4;
  const PILL =
    "h-9 rounded-full border border-card-foreground/15 bg-primary-foreground/90 text-primary shadow-md backdrop-blur-lg backdrop-saturate-150 hover:bg-muted hover:text-primary dark:bg-muted dark:backdrop-brightness-75 dark:hover:bg-card-foreground/20";
  const TEXT_PILL = cn(PILL, "gap-1.5 px-3.5 text-[13px]");

  const shareable = $derived(onShare !== undefined && (mode === "cover" || mode === "map"));

  const dropIn = (_node: Element) => ({
    duration: DROP_MS,
    easing: EASE_OUT,
    css: (t: number, u: number) =>
      reducedMotion ? `opacity: ${t}` : `opacity: ${t}; transform: translateY(${-u * DROP_PX}px)`,
  });
</script>

{#snippet iconPill(label: string, Icon: Component, onclick: (() => void) | undefined)}
  <Tooltip.Root delayDuration={800}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          aria-label={label}
          class={cn(PILL, "size-9")}
          {onclick}
        >
          <Icon />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{label}</Tooltip.Content>
  </Tooltip.Root>
{/snippet}

<div
  class="pointer-events-none absolute inset-x-0 top-[max(14px,env(safe-area-inset-top))] z-10 grid gap-3 pl-[max(16px,env(safe-area-inset-left))] pr-[max(16px,env(safe-area-inset-right))] font-sans desktop:top-9"
>
  {#if progress !== undefined}
    <div class={cn(mode !== "story" && "invisible")}>{@render progress()}</div>
  {/if}

  <div class="flex items-center justify-between gap-2">
    <div class="pointer-events-auto flex items-center gap-2">
      {#if mode === "map"}
        <div transition:dropIn>
          <Button variant="ghost" class={TEXT_PILL} onclick={onBack}>
            <ArrowLeft />
            {m.passport_map_back()}
          </Button>
        </div>
      {/if}
    </div>

    <div class="pointer-events-auto flex items-center gap-2">
      {#if mode === "story"}
        {@render iconPill(
          paused ? m.passport_play() : m.passport_pause(),
          paused ? Play : Pause,
          onTogglePause,
        )}
        <Button variant="ghost" class={TEXT_PILL} onclick={onSkip}>{m.passport_skip()}</Button>
      {/if}

      {#if shareable}
        <div transition:dropIn>
          <Button variant="ghost" class={TEXT_PILL} onclick={onShare}>
            <Share />
            {m.passport_share()}
          </Button>
        </div>
      {/if}

      {@render iconPill(closeLabel, X, onClose)}
    </div>
  </div>
</div>
