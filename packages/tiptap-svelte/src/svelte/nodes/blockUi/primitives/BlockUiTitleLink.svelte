<script module lang="ts">
  import { getContext, setContext } from "svelte";

  const INSIDE_TITLE_LINK_KEY: unique symbol = Symbol.for(
    "@reintersect/tiptap/block-ui-inside-title-link",
  );

  export const useInsideTitleLink = () =>
    getContext<boolean | undefined>(INSIDE_TITLE_LINK_KEY) === true;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import { provideLabelControl } from "./labelControl.ts";
  import RevealTooltip from "./RevealTooltip.svelte";
  import { BLOCK_UI_FOCUS_RING_CLASS } from "./visual.ts";

  interface Props {
    href: string;
    text?: string;
    label?: string;
    cue?: boolean;
    class?: string;
    children?: Snippet;
  }

  const { href, text = "", label, cue = true, class: className, children }: Props = $props();

  const live = useBlockUiLive();

  let clamped = $state(false);

  setContext(INSIDE_TITLE_LINK_KEY, true);
  provideLabelControl({
    onClamp: (value) => {
      clamped = value;
    },
  });
</script>

{#snippet titled(props: Record<string | symbol, unknown>)}
  <a
    {...props}
    {href}
    target="_blank"
    rel="noopener noreferrer"
    class={cn(
      "-my-0.5 inline-flex min-w-0 max-w-full items-start gap-1 rounded-sm py-0.5 text-inherit no-underline decoration-foreground/40 underline-offset-2 hover:underline",
      BLOCK_UI_FOCUS_RING_CLASS,
      className,
    )}
    aria-label={label}
    data-title-link
  >
    <div class="min-w-0">{@render children?.()}</div>
    {#if cue}
      <ArrowUpRight class="mt-[3px] size-3.5 shrink-0 text-tone-neutral" aria-hidden="true" />
    {/if}
    {#if label === undefined}
      <span class="sr-only">{m.common_a11y_opens_in_new_tab()}</span>
    {/if}
  </a>
{/snippet}

{#if children === undefined}
  <a
    {href}
    target="_blank"
    rel="noopener noreferrer"
    class={cn(
      "inline-flex size-6 shrink-0 items-center justify-center rounded-md text-tone-neutral transition-colors hover:bg-foreground/[0.06] hover:text-foreground",
      BLOCK_UI_FOCUS_RING_CLASS,
      className,
    )}
    aria-label={label ?? m.common_actions_open_in_new_tab()}
    data-title-link="icon"
  >
    <ArrowUpRight class="size-4" aria-hidden="true" />
  </a>
{:else if clamped && live.current}
  <RevealTooltip {text} trigger={titled} />
{:else}
  {@render titled({})}
{/if}
