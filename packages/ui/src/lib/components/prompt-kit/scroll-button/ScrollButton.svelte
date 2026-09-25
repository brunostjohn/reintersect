<script lang="ts" module>
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";
  import type { ButtonSize, ButtonVariant } from "#lib/components/ui/button/index.js";

  export type ScrollButtonProps = {
    class?: string;
    variant?: ButtonVariant;
    size?: ButtonSize;
    ref?: HTMLElement | null;
    awayFromBottom?: boolean;
    generating?: boolean;
    onclick?: (event: MouseEvent) => void;
  };

  const SCROLL_DOT_DELAYS_MS = [0, 160, 320];
</script>

<script lang="ts">
  import { Button } from "#lib/components/ui/button/index.js";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { getScrollContext } from "#lib/components/prompt-kit/scroll-button/scroll-context.svelte.js";
  import { untrack } from "svelte";
  import { browser } from "$app/environment";

  let {
    class: className,
    variant = "outline",
    size = "sm",
    ref = $bindable(null),
    awayFromBottom,
    generating = false,
    onclick,
  }: ScrollButtonProps = $props();

  // Lazy context retrieval to avoid SSR issues
  let scrollContext: ReturnType<typeof getScrollContext> | null = null;

  const contextDriven = untrack(() => awayFromBottom === undefined);
  if (browser && contextDriven) {
    scrollContext = getScrollContext();
  }

  const isAwayFromBottom = $derived(awayFromBottom ?? scrollContext?.isAwayFromBottom ?? false);
  const showGenerating = $derived(generating && isAwayFromBottom);

  const handleClick = (event: MouseEvent) => {
    scrollContext?.scrollToBottom();
    onclick?.(event);
  };
</script>

<Button
  bind:ref
  {variant}
  {size}
  aria-label={generating
    ? m.ui_scroll_button_latest_in_progress()
    : m.ui_scroll_button_latest()}
  aria-hidden={isAwayFromBottom ? undefined : "true"}
  tabindex={isAwayFromBottom ? 0 : -1}
  class={cn(
		"h-10 w-10 rounded-full transition-all duration-150 ease-out",
		isAwayFromBottom
			? "translate-y-0 scale-100 opacity-100"
			: "pointer-events-none translate-y-4 scale-95 opacity-0",
		className
	)}
  onclick={handleClick}
>
  {#if showGenerating}
    <span class="flex items-center gap-1">
      {#each SCROLL_DOT_DELAYS_MS as delay (delay)}
        <span
          class="h-1.5 w-1.5 animate-[bounce-dots_1.4s_ease-in-out_infinite] rounded-full bg-current motion-reduce:animate-none"
          style:animation-delay="{delay}ms"
        ></span>
      {/each}
    </span>
  {:else}
    <ChevronDown class="h-5 w-5" />
  {/if}
</Button>
